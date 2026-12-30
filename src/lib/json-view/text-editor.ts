import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import type { Extension, Text } from "@codemirror/state";
import { Decoration, EditorView, hoverTooltip, keymap, lineNumbers, scrollPastEnd } from "@codemirror/view";
import type { DecorationSet, Tooltip } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import scrollBarStyles from "../controls/scroll-bar.css?inline";
import { findTextChange } from "../document/text-change";
import { buildJsonIndentation } from "./json-indentation";
import { jsonLanguage } from "./json-language";
import { buildUnfoldEffects, folding } from "./folding";
import { isOnScreen, selectionMark } from "./selection-mark";
import type { TextRange } from "./selection-mark";
import { textSearch } from "./text-search";

/** What keeps a text from being JSON. */
export interface Mistake {
    /** Line to fix, and the rule for it. */
    readonly message: string;
    /** Offset of the place in the editor. */
    readonly offset: number;
}

/** How a text editor starts, and whom it tells. */
export interface TextEditorOptions {
    /** Name for screen readers. */
    readonly label: string;
    /** Spaces or tabs of one level, empty for none. */
    readonly indentation: string;
    /** Offset in the text of the first line to show. */
    readonly topOffset: number;
    /** Receives the offset in the text of the first line on screen. */
    readonly onScroll: (topOffset: number) => void;
    /** Receives whether the typing starts a new undo step, as it comes after a pause or at another place. */
    readonly onType: (isNewStep: boolean) => void;
    /** The user tried to type in a read-only text. */
    readonly onBlockedType: () => void;
    /** The user moved the cursor, other than by typing. */
    readonly onMoveCursor: () => void;
    /** The text or the selection changed, by the user or not. Receives whether the text did. */
    readonly onChange: (isTextChanged: boolean) => void;
}

const BRACKET_DISTANCE_MAX = 100_000; // characters, a longer search makes the cursor slow
const STEP_PAUSE_MILLISECONDS = 500; // as in the history of CodeMirror
const MARKED_LINE_MAX = 200; // characters. Of a longer line, such as of a file without line breaks, only one place

const COLORS = HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--color-json-key)" },
    { tag: tags.string, color: "var(--color-json-text)" },
    { tag: tags.number, color: "var(--color-json-number)" },
    { tag: [tags.bool, tags.null], color: "var(--color-json-constant)" },
    { tag: tags.comment, color: "var(--color-json-comment)" },
]);

const LOOK = EditorView.theme({
    "&": { height: "100%", color: "var(--color-foreground)", fontSize: "var(--text-sm)" },
    "&.cm-focused": { outline: "none" }, // the cursor shows the focus
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.5" },
    // lets the first lines scroll clear of the search bar
    ".cm-content": { padding: "var(--search-space, 0px) 0 0", caretColor: "var(--color-foreground)" },
    ".cm-line": { padding: "0 16px 0 4px" },
    ".cm-gutters": {
        border: "none",
        backgroundColor: "var(--color-background)", // the text scrolls below it
        color: "var(--color-muted-foreground)",
    },
    ".cm-lineNumbers .cm-gutterElement": { minWidth: "44px", padding: "0 4px 0 8px" },
    "&.cm-focused .cm-matchingBracket": {
        backgroundColor: "var(--color-json-bracket)",
        outline: "1px solid var(--color-border)",
    },
    "&.cm-focused .cm-nonmatchingBracket": { backgroundColor: "transparent" }, // the mistake has a mark of its own
    ".cm-mistake": { textDecoration: "underline wavy var(--color-destructive)", textDecorationSkipInk: "none" },
    ".cm-tooltip": {
        maxWidth: "300px",
        padding: "4px 8px",
        border: "none",
        borderRadius: "6px",
        backgroundColor: "var(--color-tooltip)",
        color: "var(--color-tooltip-foreground)",
        fontFamily: "var(--font-sans)",
        fontSize: "var(--text-xs)",
    },
});

const readOnly = new Compartment();
const indentation = new Compartment();
const moveMistake = StateEffect.define<Mistake | null>();

const mistakeMark = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(mark, transaction) {
        let newMark = mark.map(transaction.changes);
        for (const effect of transaction.effects) {
            if (effect.is(moveMistake)) {
                newMark = buildMistakeMark(transaction.state.doc, effect.value);
            }
        }
        return newMark;
    },
    provide: (field) => EditorView.decorations.from(field),
});

const EXTENSIONS: Extension = [
    lineNumbers(),
    folding,
    bracketMatching({ brackets: "[]{}", maxScanDistance: BRACKET_DISTANCE_MAX }),
    jsonLanguage,
    indentOnInput(),
    syntaxHighlighting(COLORS),
    selectionMark,
    textSearch,
    mistakeMark,
    keymap.of([...defaultKeymap, indentWithTab]), // Escape and then Tab leaves the text
    scrollPastEnd(),
    hoverTooltip(findMistakeTooltip, { hideOnChange: true }),
    LOOK,
];

/**
 * Text editor for JSON, drawn inside an element. It has no undo of its own.
 *
 * @param host - Element to fill. It must not have a shadow root yet.
 * @param text - Text to show, with `\n` as line ending.
 * @param options - How it starts, and whom it tells.
 * @returns Editor. The caller destroys it.
 */
export function buildTextEditor(host: HTMLElement, text: string, options: TextEditorOptions): EditorView {
    // CodeMirror adds a <style> element to a page, which the content security policy blocks. Not to a shadow root
    const parent = host.attachShadow({ mode: "open" });
    const scrollBarSheet = new CSSStyleSheet(); // the styles of the page end at a shadow root
    scrollBarSheet.replaceSync(scrollBarStyles);
    parent.adoptedStyleSheets = [scrollBarSheet];

    const top = Math.min(options.topOffset, text.length); // the text may be shorter than last time
    const editor = new EditorView({
        doc: text,
        extensions: [
            EXTENSIONS,
            indentation.of(buildIndentation(options.indentation)),
            readOnly.of(EditorState.readOnly.of(false)),
            EditorView.contentAttributes.of({ "aria-label": options.label }),
            followTyping(options.onType),
            guardInput(options.onBlockedType),
            followCursor(options.onMoveCursor),
            EditorView.updateListener.of(({ docChanged, selectionSet }) => {
                if (docChanged || selectionSet) {
                    options.onChange(docChanged);
                }
            }),
        ],
        parent,
        scrollTo: EditorView.scrollIntoView(top, { y: "start", yMargin: 0 }),
    });
    editor.scrollDOM.addEventListener("scroll", () => {
        options.onScroll(editor.lineBlockAtHeight(editor.scrollDOM.scrollTop).from);
    });
    return editor;
}

/**
 * Change the text to another one. Only the part that differs changes, so the cursor and the scroll position stay.
 * While the user is in the text, as after an undo, the cursor goes to the change.
 *
 * @param editor - Editor to change.
 * @param text - New text, with `\n` as line ending.
 */
export function showText(editor: EditorView, text: string): void {
    const change = findTextChange(editor.state.doc.toString(), text);
    if (change === null) {
        return;
    }
    const isInText = editor.hasFocus;
    editor.dispatch({
        changes: change,
        selection: isInText ? { anchor: change.from + change.insert.length } : undefined,
        scrollIntoView: isInText,
        annotations: Transaction.remote.of(true), // not typed by the user
    });
}

/** Where the user is in the text. */
export interface TextPosition {
    readonly cursor: number;
    /** Offset of the first line on screen. */
    readonly top: number;
    /** Whether the cursor goes to the middle of the screen, in place of the first line to the top. */
    readonly isAtCursor: boolean;
}

/**
 * Change the text to the same data with other spaces and line breaks.
 *
 * @param editor - Editor to change.
 * @param text - New text, with `\n` as line ending.
 * @param position - Where the user is in the new text.
 */
export function showNewLayout(editor: EditorView, text: string, { cursor, top, isAtCursor }: TextPosition): void {
    const change = findTextChange(editor.state.doc.toString(), text);
    if (change === null) {
        return;
    }
    const topLine = text.lastIndexOf("\n", top - 1) + 1;
    editor.dispatch({
        changes: change,
        selection: { anchor: cursor },
        effects: isAtCursor
            ? EditorView.scrollIntoView(cursor, { y: "center" })
            : EditorView.scrollIntoView(topLine, { y: "start", yMargin: 0 }),
        annotations: Transaction.remote.of(true), // not typed by the user
    });
}

/**
 * Change what Tab and a new line put in.
 *
 * @param editor - Editor to change.
 * @param level - Spaces or tabs of one level, empty for none.
 */
export function setIndentation(editor: EditorView, level: string): void {
    editor.dispatch({ effects: indentation.reconfigure(buildIndentation(level)) });
}

/**
 * Underline the line that keeps the text from being JSON. Its message shows while the pointer is on it.
 *
 * @param editor - Editor to change.
 * @param mistake - Place and message. Null for none.
 */
export function showMistake(editor: EditorView, mistake: Mistake | null): void {
    editor.dispatch({ effects: moveMistake.of(mistake) });
}

/**
 * Stop the user from typing, or let them again.
 *
 * @param editor - Editor to change.
 * @param isReadOnly - Whether the text can only be read.
 */
export function setReadOnly(editor: EditorView, isReadOnly: boolean): void {
    editor.dispatch({ effects: readOnly.reconfigure(EditorState.readOnly.of(isReadOnly)) });
}

/**
 * Put the cursor at a place, in the middle of the screen.
 *
 * @param editor - Editor to change.
 * @param offset - Offset of the place.
 */
export function goToOffset(editor: EditorView, offset: number): void {
    const anchor = Math.min(offset, editor.state.doc.length);
    editor.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
    editor.focus();
}

/**
 * Select a part of the text and bring it on screen. The focus stays where it is.
 *
 * @param editor - Editor to change.
 * @param range - Part to select.
 */
export function selectText(editor: EditorView, { from, to }: TextRange): void {
    editor.dispatch({
        selection: { anchor: from, head: to },
        effects: [
            ...buildUnfoldEffects(editor.state, from),
            EditorView.scrollIntoView(from, { y: isOnScreen(editor, from) ? "nearest" : "center" }),
        ],
    });
}

/**
 * Put a text in the place of others, as one undo step.
 *
 * @param editor - Editor to change.
 * @param ranges - Parts to replace, in order. After a single one, the cursor goes behind the new text.
 * @param insert - Text to put in.
 */
export function replaceText(editor: EditorView, ranges: readonly TextRange[], insert: string): void {
    const selection = ranges.length === 1 ? { anchor: ranges[0].from + insert.length } : undefined;
    editor.dispatch({
        changes: ranges.map(({ from, to }) => ({ from, to, insert })),
        selection,
        userEvent: "input.replace",
    });
}

function buildIndentation(level: string): Extension {
    const unit = /^(?: +|\t+)$/.test(level) ? level : "  "; // CodeMirror refuses a mix, and none at all
    return [indentUnit.of(unit), buildJsonIndentation(level !== "")];
}

function followTyping(onType: (isNewStep: boolean) => void): Extension {
    let typedAt = 0;
    let typedHead = -1;
    return EditorView.updateListener.of(({ docChanged, startState, state, transactions }) => {
        const isRemote = transactions.some((transaction) => transaction.annotation(Transaction.remote) === true);
        if (!docChanged || isRemote) {
            return;
        }
        const now = performance.now();
        const isReplace = transactions.some((transaction) => transaction.isUserEvent("input.replace"));
        const isMoved = startState.selection.main.head !== typedHead;
        onType(isReplace || isMoved || now - typedAt > STEP_PAUSE_MILLISECONDS);
        typedAt = now;
        typedHead = isReplace ? -1 : state.selection.main.head; // typing after a replace is a step of its own
    });
}

function followCursor(onMoveCursor: () => void): Extension {
    return EditorView.updateListener.of(({ docChanged, selectionSet, view }) => {
        if (selectionSet && !docChanged && view.hasFocus) {
            onMoveCursor();
        }
    });
}

function guardInput(onBlockedType: () => void): Extension {
    return EditorView.domEventHandlers({
        beforeinput(event, { state }) {
            if (state.readOnly) {
                onBlockedType();
            }
            return event.inputType.startsWith("history"); // the web view would undo without the document
        },
    });
}

// the line of the place. When it is empty, as at the end of the file, the last one with text
function buildMistakeMark(text: Text, mistake: Mistake | null): DecorationSet {
    if (mistake === null) {
        return Decoration.none;
    }
    const offset = Math.min(mistake.offset, text.length);
    let line = text.lineAt(offset);
    while (line.text.trim() === "" && line.number > 1) {
        line = text.line(line.number - 1);
    }
    let from = line.from + line.text.search(/\S|$/);
    let to = line.from + line.text.trimEnd().length;
    if (to - from > MARKED_LINE_MAX) {
        from = Math.min(offset, to - 1);
        to = from + 1;
    }
    if (from >= to) {
        return Decoration.none; // no text at all
    }
    return Decoration.set(Decoration.mark({ class: "cm-mistake", message: mistake.message }).range(from, to));
}

function findMistakeTooltip({ state }: EditorView, position: number): Tooltip | null {
    const mark = state.field(mistakeMark).iter();
    if (mark.value === null || position < mark.from || position > mark.to) {
        return null;
    }
    const dom = document.createElement("div");
    dom.textContent = String(mark.value.spec.message);
    return { pos: position, above: true, create: () => ({ dom }) };
}
