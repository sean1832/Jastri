import {
    acceptCompletion,
    autocompletion,
    closeBrackets,
    closeBracketsKeymap,
    completionStatus,
    insertBracket,
    selectedCompletionIndex,
    setSelectedCompletion,
    startCompletion,
} from "@codemirror/autocomplete";
import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { bracketMatching, indentService, StreamLanguage } from "@codemirror/language";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { Decoration, drawSelection, EditorView, hoverTooltip, keymap, placeholder, ViewPlugin } from "@codemirror/view";
import type { DecorationSet, ViewUpdate } from "@codemirror/view";
import { buildCodeEditor } from "../code-editor/code-editor";
import { findFormulaField } from "../document/results";
import type { FormulaDetails, FormulaField } from "../document/results";
import {
    findComparedPath,
    findCompletion,
    findFieldAt,
    findMatches,
    findCallAt,
    findOpenText,
    isInAggregate,
    isValueMissing,
} from "../formula/completion";
import type { ObjectPath } from "../formula/completion";
import { findFieldReferences, namePath } from "../formula/field-path";
import type { FieldPath } from "../formula/field-path";
import { findOperatorChange } from "../formula/foreign-operators";
import type { FormulaMistake } from "../formula/formula-error";
import { FUNCTIONS, IF_FUNCTION, writeArguments } from "../formula/functions";
import type { FormulaFunction } from "../formula/functions";
import { findItemCompletion } from "../formula/item-completion";
import { buildIndentation } from "../formula/layout";
import { FORMULA_LENGTH_MAX } from "../formula/syntax-tree";
import { isOperator, readTokens, SELF_WORD } from "../formula/tokens";
import type { Token } from "../formula/tokens";
import { writeFieldValue, writeItemValues } from "./field-value-text";
import { buildIcon, buildOption, findTypedPart, isWritten } from "./formula-choices";
import type { Choice, Offer } from "./formula-choices";
import { functionHint } from "./function-hint";
import { buildItemOffer } from "./item-choices";
import { offerRename } from "./rename-box";
import type { RenameBoxOptions } from "./rename-box";

/** What a formula editor asks for, and whom it tells. */
export interface FormulaEditorOptions extends Pick<RenameBoxOptions, "findNamedField" | "onRename"> {
    /** Name for screen readers. */
    readonly label: string;
    /** Gives the fields that a formula can name now. */
    readonly readDetails: () => FormulaDetails;
    /** Whether a formula with its own field in it can set the value once. The list then offers `self`. */
    readonly canSetOnce: () => boolean;
    /** Receives the text after typing or a pick, and whether that starts a new undo step. */
    readonly onInput: (text: string, isNewStep: boolean) => void;
    /** Runs on Enter when nothing in the list is picked. Tells whether it did something, else Enter starts a line. */
    readonly onEnter: () => boolean;
    /** Runs on Ctrl+Enter, or Cmd+Enter on a Mac, when the user is done with the formula. */
    readonly onFinish: () => void;
    /** Receives the number of characters that fit in a line, at the start and after a change of the width. */
    readonly onResize: (lineLength: number) => void;
}

const LINE_PADDING_PIXELS = 7;
const SHOWN_LINES_MIN = 3; // room for a longer formula, and fewer jumps while typing
const CALCULATION_SIGNS: readonly string[] = ["+", "-", "*", "/", "^"]; // only a number can come after them
const NESTABLE_FUNCTIONS = [IF_FUNCTION, ...FUNCTIONS.filter(({ kind }) => kind !== "aggregate")];
const AGGREGATE_FUNCTIONS = FUNCTIONS.filter(({ kind }) => kind === "aggregate");

const LOOK = EditorView.theme({
    ".cm-scroller": { maxHeight: "50vh", overflow: "auto" },
    ".cm-content": { minHeight: `calc(${SHOWN_LINES_MIN}lh + 8px)`, padding: "4px 0" }, // also takes the clicks there
    ".cm-line": { padding: `0 ${LINE_PADDING_PIXELS}px` },
    ".cm-cursor": { borderLeftColor: "var(--color-foreground)" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
        backgroundColor: "var(--color-code-selection)",
    },
    ".cm-placeholder": { color: "var(--color-muted-foreground)" },
    // the list, the hints, and the box for a new name. A hint under the pointer is inside a tooltip
    ".cm-tooltip:is(.cm-tooltip-autocomplete, .cm-hint, .cm-renameBox, :has(> .cm-hint))": {
        maxWidth: "none",
        padding: "0",
        overflow: "hidden", // the rows of the list go from edge to edge
        border: "1px solid var(--color-border)",
        borderRadius: "4px",
        backgroundColor: "var(--color-popover)",
        color: "var(--color-popover-foreground)",
        boxShadow: "var(--shadow-menu)",
        fontSize: "var(--text-sm)",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul": {
        minWidth: "230px",
        maxWidth: "min(340px, 90vw)",
        maxHeight: "264px", // 12 rows
        fontFamily: "var(--font-mono)",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        height: "22px",
        padding: "0 8px 0 5px",
        lineHeight: "22px",
        cursor: "pointer",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: "var(--color-accent)",
        color: "var(--color-accent-foreground)",
    },
    ".cm-hint > p": { maxWidth: "min(320px, 90vw)", margin: "0", padding: "4px 8px", lineHeight: "1.4" },
    ".cm-hint > p:first-child": { fontFamily: "var(--font-mono)", overflowWrap: "anywhere" },
    ".cm-hint > p:nth-child(2)": { borderTop: "1px solid var(--color-border)" },
    ".cm-hint > p:nth-child(n + 3)": { paddingTop: "0" },
    ".cm-mistakeHint > p:first-child": { fontFamily: "inherit", color: "var(--color-destructive)" },
    ".cm-tooltip .cm-tooltip-section:not(:first-child)": { borderTopColor: "var(--color-border)" }, // two hints at once
    ".cm-hint strong": { color: "var(--color-link)" }, // the current argument
    ".cm-functionName": { color: "var(--color-code-function)" },
    ".cm-fieldName": { color: "var(--color-code-key)" },
    ".cm-value-number": { color: "var(--color-code-number)" },
    ".cm-value-boolean": { color: "var(--color-code-constant)" },
    ".cm-value-text": { color: "var(--color-code-text)" },
    ".cm-choiceIcon": { flexShrink: "0", width: "14px", height: "14px" },
    ".cm-choiceIcon-field": { color: "var(--color-code-key)" },
    ".cm-choiceIcon-self": { color: "var(--color-code-constant)" },
    ".cm-choiceIcon-option": { color: "var(--color-code-text)" },
    ".cm-choiceIcon-value": { color: "var(--color-code-number)" },
    ".cm-choiceIcon-item": { color: "var(--color-muted-foreground)" },
    ".cm-choiceIcon-function": { color: "var(--color-code-function)" },
    ".cm-completionLabel": {
        flexShrink: "0",
        maxWidth: "calc(100% - 20px)",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    ".cm-completionMatchedText": { color: "var(--color-link)", fontWeight: "bold", textDecoration: "none" },
    ".cm-completionDetail": {
        minWidth: "0", // gives way to the name
        margin: "0 0 0 auto",
        paddingLeft: "10px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        color: "var(--color-muted-foreground)",
        fontStyle: "normal",
    },
});

/**
 * Text editor for a formula, drawn inside an element. It has no undo of its own.
 *
 * @param host - Element to fill. It must not have a shadow root yet.
 * @param text - Formula over any number of lines, with `\n` as line ending.
 * @param options - What it asks for, and whom it tells.
 * @returns Editor. The caller destroys it.
 */
export function buildFormulaEditor(host: HTMLElement, text: string, options: FormulaEditorOptions): EditorView {
    function finish(): boolean {
        options.onFinish();
        return true;
    }

    const editor: EditorView = buildCodeEditor(host, text, {
        label: options.label,
        takesHostFocus: true,
        onType: (isNewStep) => options.onInput(editor.state.doc.toString(), isNewStep),
        extensions: [
            formulaLanguage,
            LOOK,
            placeholder("None"),
            drawSelection(), // the browser hides the cursor while a name is selected
            EditorView.lineWrapping,
            bracketMatching({ brackets: "()[]" }),
            indentation,
            operatorChanges, // before the pairs, as it takes a typed parenthesis too
            pairs,
            shownMistakes,
            mistakeMarks,
            mistakeHint,
            offerChoices(options),
            showValues(options.readDetails),
            functionHint,
            offerRename({
                readOwnKey: () => options.readDetails().key,
                findNamedField: options.findNamedField,
                onRename: options.onRename,
            }),
            keymap.of([
                { key: "Enter", run: options.onEnter },
                { key: "Mod-Enter", run: finish },
            ]),
            EditorView.updateListener.of(({ geometryChanged, view }) => {
                if (geometryChanged) {
                    const width = view.scrollDOM.clientWidth - 2 * LINE_PADDING_PIXELS;
                    options.onResize(Math.floor(width / view.defaultCharacterWidth));
                }
            }),
        ],
    });
    return editor;
}

/**
 * Empty the brackets of an item and open the list to pick another one.
 *
 * @param editor - Editor to change.
 * @param place - Offsets of the part between the brackets.
 */
export function pickItem(editor: EditorView, { start, end }: { readonly start: number; readonly end: number }): void {
    editor.focus();
    editor.dispatch({
        changes: { from: start, to: end },
        selection: { anchor: start },
        userEvent: "input.replace",
        scrollIntoView: true,
    });
    startCompletion(editor);
}

/**
 * Underline the parts of the formula with a mistake. Pointing at one shows its message.
 *
 * @param editor - Editor to change.
 * @param mistakes - Mistakes of the text that it shows. Empty for none.
 */
export function showMistakes(editor: EditorView, mistakes: readonly FormulaMistake[]): void {
    editor.dispatch({ effects: setMistakes.of(mistakes) });
}

// ============ colors and lines ============

/** Parts of the current line that are not read yet. */
interface LineState {
    tokens: readonly Token[];
}

const formulaLanguage = StreamLanguage.define<LineState>({
    name: "formula",
    startState: () => ({ tokens: [] }),
    token(stream, state) {
        if (stream.sol()) {
            state.tokens = readTokens(stream.string.slice(0, FORMULA_LENGTH_MAX)); // a longer one is a mistake
        }
        const token = state.tokens.find(({ end }) => end > stream.pos);
        if (token === undefined) {
            stream.skipToEnd();
            return null;
        }
        if (token.start > stream.pos) {
            stream.pos = token.start; // the spaces before it
            return null;
        }
        stream.pos = token.end;
        return findTag(token);
    },
});

const indentation = indentService.of(({ state }, position) => {
    let level = 0;
    for (const { text } of readTokens(state.sliceDoc(0, position))) {
        if (text === "(" || text === "[") {
            level += 1;
        }
        if (text === ")" || text === "]") {
            level -= 1;
        }
    }
    return buildIndentation(Math.max(level, 0)).length;
});

// a typed half brings the other one
const pairs: Extension = [
    closeBrackets(),
    EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["(", "[", "{", '"', "'"] } }]),
    keymap.of(closeBracketsKeymap),
];

// `&&` becomes `and` while the user types on. A pasted one stays, and is a mistake
const operatorChanges = EditorView.inputHandler.of((view, from, to, text) => {
    const change =
        from === to && text.length === 1 && !view.composing
            ? findOperatorChange(view.state.sliceDoc(), from, text)
            : undefined;
    if (change === undefined) {
        return false;
    }
    const { start, insert } = change;
    const changed = view.state.update({
        changes: { from: start, to: from, insert },
        selection: { anchor: start + insert.length },
    });
    const typed =
        insertBracket(changed.state, text) ??
        changed.state.update(changed.state.replaceSelection(text), { userEvent: "input.type", scrollIntoView: true });
    view.dispatch([changed, typed]);
    return true;
});

// name of the highlighting tag. Null for plain text
function findTag(token: Token): string | null {
    switch (token.kind) {
        case "key":
            return "propertyName";
        case "unclosed":
            return token.text.startsWith("{") ? "propertyName" : "string";
        case "text":
            return "string";
        case "boolean":
            return "bool";
        case "self":
            return "self";
        case "function":
            return "name.function";
        case "number":
            return "number";
        case "sign":
        case "dot":
        case "bracket":
        case "colon":
        case "word":
        case "reserved":
        case "unknown":
            return null;
        default:
            return token satisfies never;
    }
}

// ============ mistake ============

/** Mistake at its place in the text. */
interface PlacedMistake {
    readonly message: string;
    readonly from: number;
    readonly to: number;
}

const setMistakes = StateEffect.define<readonly FormulaMistake[]>();

const shownMistakes = StateField.define<readonly FormulaMistake[]>({
    create: () => [],
    update(mistakes, { effects }) {
        let newMistakes = mistakes;
        for (const effect of effects) {
            if (effect.is(setMistakes)) {
                newMistakes = effect.value;
            }
        }
        return newMistakes;
    },
});

const mistakeMarks = ViewPlugin.fromClass(
    class {
        decorations: DecorationSet;

        constructor(view: EditorView) {
            this.decorations = buildMistakeMarks(view);
        }

        update({ docChanged, selectionSet, focusChanged, startState, state, view }: ViewUpdate): void {
            const isChanged = startState.field(shownMistakes) !== state.field(shownMistakes);
            if (docChanged || selectionSet || focusChanged || isChanged) {
                this.decorations = buildMistakeMarks(view);
            }
        }
    },
    { decorations: (plugin) => plugin.decorations },
);

const mistakeHint = hoverTooltip(
    ({ state }, position) => {
        const mistake = placeMistakes(state).find(({ from, to }) => from <= position && position <= to);
        if (mistake === undefined) {
            return null;
        }
        const { message, from: pos, to: end } = mistake;
        return { pos, end, above: true, create: () => ({ dom: buildMistakeHint(message) }) };
    },
    { hideOnChange: true },
);

function buildMistakeHint(message: string): HTMLElement {
    const line = document.createElement("p");
    line.textContent = message;
    const dom = document.createElement("div");
    dom.className = "cm-hint cm-mistakeHint";
    dom.append(line);
    return dom;
}

function buildMistakeMarks({ state, hasFocus }: EditorView): DecorationSet {
    const text = state.doc.toString();
    const { head } = state.selection.main;
    const mistakes = placeMistakes(state);
    const nearest = mistakes.findLast(({ from }) => from <= head);
    const marks = mistakes.flatMap((mistake) => {
        const { from, to } = mistake;
        const isSameWord = /^(?:\S*|\s*)$/.test(text.slice(to, head)); // `unit` on the way to `unit-price`
        const isTyping = hasFocus && mistake === nearest && isSameWord; // not finished yet
        return isTyping ? [] : [Decoration.mark({ class: "cm-mistake" }).range(from, to)];
    });
    return Decoration.set(marks, true);
}

// without those of the whole formula
function placeMistakes(state: EditorState): readonly PlacedMistake[] {
    const tokens = readTokens(state.doc.toString());
    return state.field(shownMistakes).flatMap(({ message, span }) => {
        const from = span && tokens.at(span.first)?.start;
        const to = span && tokens.at(span.last)?.end;
        return from === undefined || to === undefined ? [] : [{ message, from, to }]; // or of the text before the last key
    });
}

// ============ list of what can come next ============

function offerChoices({ readDetails, canSetOnce }: FormulaEditorOptions): Extension {
    let pressedStart: number | null = null; // of the name that was selected when the mouse button went down

    function findOffer(state: EditorState): Offer | null {
        const text = state.doc.toString();
        const { from, to, empty } = state.selection.main;
        const { key: ownKey, fields } = readDetails();
        const canUseLists = isInAggregate(text, from);
        const call = findCallAt(text, from)?.definition;
        const takesWholeList = call?.kind === "aggregate" && call.valueType === "any";
        const isInCalculation = CALCULATION_SIGNS.includes(findSignBefore(text, from));
        const findFollower = ({ kind, findFields }: FormulaField): Choice["follower"] => {
            if (kind === "list" && !canUseLists) {
                return "["; // one of its items
            }
            return findFields === undefined || (kind === "list" && takesWholeList) ? undefined : ".";
        };
        const buildFieldChoices = (objectPath: ObjectPath): readonly Choice[] => {
            const usableFields = findFieldsIn(fields, objectPath).filter(({ kind, items, isCircular }) => {
                const isUnfit = isInCalculation && (kind === "text" || kind === "boolean");
                return !isCircular && !isUnfit && (canUseLists || items?.list.items.length !== 0);
            });
            const lists = usableFields.filter(({ kind }) => kind === "list");
            const others = usableFields.filter(({ kind }) => kind !== "list");
            const sortedFields = canUseLists ? [...lists, ...others] : usableFields; // a function for lists needs one
            return sortedFields.map((field) => {
                const detail = writeFieldValue(field);
                return { name: field.key, detail, kind: "field", icon: field.kind, follower: findFollower(field) };
            });
        };
        if (!empty) {
            const field = findFieldAt(text, from, ownKey);
            if (field?.start !== from || field.end !== to) {
                return null;
            }
            const choices = buildFieldChoices(getObjectPath(field.path));
            return {
                start: from,
                end: to,
                query: "",
                choices: choices.filter(({ name }) => name !== field.path.at(-1)),
            };
        }
        const item = findItemCompletion(text, from);
        const isPath = item?.key !== undefined && !item.isText && /[.[]/.test(item.query); // as `name: order.`
        if (item !== null && !isPath) {
            return buildItemOffer(item, fields);
        }
        const optionsAt = (start: number): readonly Choice[] => {
            const comparedPath = findComparedPath(text, start, ownKey);
            const options = (comparedPath && findFormulaField(fields, comparedPath)?.options) ?? [];
            return options.map((option) => ({ name: option, detail: "", kind: "option", icon: "text" }));
        };
        const openText = findOpenText(text, from);
        if (openText !== null) {
            const options = findMatches(optionsAt(openText.start), openText.query);
            return options.length === 0 ? null : { ...openText, choices: options };
        }
        const functions = canUseLists ? NESTABLE_FUNCTIONS : [...NESTABLE_FUNCTIONS, ...AGGREGATE_FUNCTIONS];
        const choices = [...buildFieldChoices([]), ...functions.map(buildFunctionChoice)];
        const ownField = fields.find(({ key }) => key === ownKey);
        if (ownField !== undefined && canSetOnce()) {
            choices.push({ name: SELF_WORD, detail: writeFieldValue(ownField), kind: "self", icon: ownField.kind });
        }
        const names = [...choices.map(({ name }) => name), ...fields.flatMap(({ options = [] }) => options)];
        const completion = findCompletion(text, from, (objectPath) => {
            return objectPath.length === 0 ? names : findFieldsIn(fields, objectPath).map(({ key }) => key);
        });
        if (completion === null) {
            return null;
        }
        const { start, query, objectPath } = completion;
        if (objectPath.length > 0 || text[start] === "{") {
            return { ...completion, choices: findMatches(buildFieldChoices(objectPath), query) }; // only a key can come
        }
        return { ...completion, choices: findMatches([...optionsAt(start), ...choices], query) };
    }

    function findResult({ state }: CompletionContext): CompletionResult | null {
        const offer = findOffer(state);
        if (offer === null) {
            return null;
        }
        const { start, end, choices } = offer;
        const [best] = choices;
        if (best !== undefined && isWritten(best, state, offer)) {
            return null; // nothing left to add
        }
        return {
            from: start,
            to: end,
            filter: false,
            options: choices.map((choice) => buildOption(choice, offer)),
            getMatch: ({ label }) => findTypedPart(label, offer.query),
        };
    }

    function click(event: MouseEvent, view: EditorView): void {
        const { head, empty } = view.state.selection.main;
        if (!empty || event.detail > 1) {
            return; // the user selects text
        }
        const text = view.state.doc.toString();
        const token = findTokenUnder(event, view);
        if (token?.kind !== "key" && token?.kind !== "self") {
            const isOnOperator = token !== undefined && isOperator(token);
            if (!isOnOperator && isValueMissing(text, head)) {
                startCompletion(view);
            }
            return;
        }
        const isAtEnd = text.slice(head).trim() === "" && token.end === head; // ready to go on
        if (!isAtEnd && token.start !== pressedStart) {
            view.dispatch({ selection: { anchor: token.start, head: token.end } });
        } // else the second click puts the caret in the name, as in any text box
    }

    // a deleted name is one that the user wants to change
    function offerAfterDelete({ state, transactions, view }: ViewUpdate): void {
        const isDeleted = transactions.some((transaction) => transaction.isUserEvent("delete"));
        if (isDeleted && completionStatus(state) === null) {
            startCompletion(view);
        }
    }

    return [
        autocompletion({
            override: [findResult],
            icons: false, // they are letters
            addToOptions: [{ position: 20, render: ({ type }) => buildIcon(type) }],
            selectOnOpen: false, // Enter and Tab keep their use until the user types a name or moves in the list
        }),
        keymap.of([{ key: "Tab", run: acceptCompletion }]),
        EditorView.updateListener.of(offerAfterDelete),
        EditorView.updateListener.of(({ state, view }) => {
            const isUnselected = completionStatus(state) === "active" && selectedCompletionIndex(state) === null;
            if (isUnselected && (findOffer(state)?.query ?? "") !== "") {
                view.dispatch({ effects: setSelectedCompletion(0) });
            }
        }),
        EditorView.domEventHandlers({
            mousedown(_event, { state }) {
                const { from, to } = state.selection.main;
                const field = findFieldAt(state.doc.toString(), from, readDetails().key);
                pressedStart = field?.start === from && field.end === to ? from : null;
            },
            click,
        }),
    ];
}

function getObjectPath([firstKey, ...steps]: FieldPath): ObjectPath {
    return steps.length === 0 ? [] : [firstKey, ...steps.slice(0, -1)];
}

// for an item that is not found, those of any item
function findFieldsIn(fields: readonly FormulaField[], objectPath: ObjectPath): readonly FormulaField[] {
    const [firstKey, ...steps] = objectPath;
    if (firstKey === undefined) {
        return fields;
    }
    const path: FieldPath = [firstKey, ...steps];
    const object = findFormulaField(fields, path);
    if (object !== undefined || typeof path.at(-1) === "string") {
        return object?.findFields?.() ?? [];
    }
    return findFieldsIn(fields, getObjectPath(path));
}

// operator before the value at the caret, or before its path as in `2 * size.`. Empty for none
function findSignBefore(text: string, caret: number): string {
    const before = readTokens(text).filter(({ end }) => end <= caret);
    if (before.at(-1)?.kind !== "dot") {
        return before.at(-1)?.text ?? "";
    }
    const pathEnd = before.at(-2)?.end;
    const path = findFieldReferences(before.slice(0, -1), "").find(({ end }) => end === pathEnd);
    return before.findLast(({ end }) => end <= (path?.start ?? 0))?.text ?? "";
}

function buildFunctionChoice(definition: FormulaFunction): Choice {
    const { name } = definition;
    return { name, detail: writeArguments(definition), kind: "function", icon: "function", follower: "(" };
}

// undefined beside the text. A click puts the caret at the nearest side of the character under the pointer
function findTokenUnder({ clientX }: MouseEvent, view: EditorView): Token | undefined {
    const { head } = view.state.selection.main;
    const offset = [Math.max(head - 1, 0), head].find((position) => {
        const box = view.coordsForChar(position);
        return box !== null && box.left <= clientX && clientX < box.right;
    });
    const tokens = offset === undefined ? [] : readTokens(view.state.doc.toString());
    return tokens.find(({ start, end }) => offset !== undefined && start <= offset && offset < end);
}

// ============ values ============

function showValues(readDetails: () => FormulaDetails): Extension {
    return hoverTooltip(
        ({ state }, position) => {
            const { key: ownKey, fields } = readDetails();
            const place = findFieldAt(state.doc.toString(), position, ownKey);
            const field = place && findFormulaField(fields, place.path);
            if (place === undefined || field === undefined) {
                return null; // the mistake says what is wrong with it
            }
            const isItem = place.kind === "item"; // its key is the index, also for a lookup
            const name = isItem ? namePath(place.path.slice(0, -1)) + field.key : namePath(place.path);
            return {
                pos: place.start,
                end: place.end,
                above: true,
                create: () => ({ dom: buildValueHint(name, field, isItem) }),
            };
        },
        { hideOnChange: true },
    );
}

function buildValueHint(fieldName: string, field: FormulaField, isItem: boolean): HTMLElement {
    const name = document.createElement("span");
    name.className = "cm-fieldName";
    name.textContent = fieldName;
    const value = document.createElement("span");
    value.className = `cm-value-${field.kind}`;
    value.textContent = isItem ? writeItemValues(field) : writeFieldValue(field);
    const line = document.createElement("p");
    line.append(name, ": ", value);
    const dom = document.createElement("div");
    dom.className = "cm-hint";
    dom.append(line);
    return dom;
}
