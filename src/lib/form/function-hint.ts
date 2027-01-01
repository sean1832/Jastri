import { StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap, showTooltip } from "@codemirror/view";
import type { Tooltip } from "@codemirror/view";
import { findCallAt } from "../formula/completion";
import type { Call } from "../formula/completion";
import { readTokens } from "../formula/tokens";
import type { FunctionName } from "../formula/tokens";

/** Value that a function takes. */
interface Argument {
    readonly name: string;
    /** Value that the function uses when the argument is left out. Undefined for one that it needs. */
    readonly defaultValue?: string;
}

/** What a function does, for the user. */
interface FunctionDescription {
    readonly arguments: readonly Argument[];
    /** Paragraphs. The first says what the function does, the others give the details. */
    readonly description: readonly string[];
}

const FUNCTIONS: Readonly<Record<FunctionName, FunctionDescription>> = {
    sqrt: {
        arguments: [{ name: "x" }],
        description: ["Return the square root of x.", "x must be 0 or more."],
    },
    round: {
        arguments: [{ name: "number" }, { name: "decimals", defaultValue: "0" }],
        description: [
            "Round a number to a given precision in decimal digits.",
            "The return value is a whole number if decimals is omitted. decimals must be a whole number from 0 to 15. Halves round away from zero, so 2.5 becomes 3.",
        ],
    },
};

const closeHint = StateEffect.define();

// function that the hint is about. Null while it is closed
const shownCall = StateField.define<Call | null>({
    create: () => null,
    update(shown, transaction) {
        const { docChanged, effects, newDoc, newSelection } = transaction;
        const isTyped = docChanged && (transaction.isUserEvent("input") || transaction.isUserEvent("delete"));
        if (effects.some((effect) => effect.is(closeHint)) || (shown === null && !isTyped)) {
            return null;
        }
        const call = findCallAt(newDoc.toString(), newSelection.main.head);
        const isSame = call?.start === shown?.start && call?.argumentIndex === shown?.argumentIndex;
        return isSame && call?.name === shown?.name ? shown : call; // the same one is not drawn again
    },
    provide: (field) => showTooltip.from(field, (call) => call && buildHint(call)),
});

/**
 * Hint for the function that the user types in, with the argument at the cursor. Escape closes it. The name of a
 * function shows the hint under the pointer too.
 */
export const functionHint: Extension = [
    shownCall,
    EditorView.focusChangeEffect.of((_state, isFocused) => (isFocused ? null : closeHint.of(null))),
    keymap.of([{ key: "Escape", run: close }]),
    hoverTooltip(findHoverHint, { hideOnChange: true }),
];

/**
 * Arguments of a function, as a formula writes them.
 *
 * @param name - Name of the function.
 * @returns Names in parentheses, such as `(number, decimals = 0)`. One with a default value can be left out.
 */
export function writeArguments(name: FunctionName): string {
    return `(${FUNCTIONS[name].arguments.map(writeArgument).join(", ")})`;
}

function writeArgument({ name, defaultValue }: Argument): string {
    return defaultValue === undefined ? name : `${name} = ${defaultValue}`;
}

function findHoverHint({ state }: EditorView, position: number): Tooltip | null {
    if (state.field(shownCall) !== null) {
        return null; // one hint at a time
    }
    for (const token of readTokens(state.doc.toString())) {
        if (token.kind === "function" && token.start <= position && position <= token.end) {
            const { name, start: pos, end } = token;
            return { pos, end, above: true, create: () => ({ dom: buildContent(name) }) };
        }
    }
    return null;
}

// above the first line, so that it covers no part of the formula
function buildHint(call: Call): Tooltip {
    return { pos: 0, above: true, create: () => ({ dom: buildContent(call.name, call.argumentIndex) }) };
}

// false when it was closed already
function close({ state, dispatch }: EditorView): boolean {
    if (state.field(shownCall) === null) {
        return false;
    }
    dispatch({ effects: closeHint.of(null) });
    return true;
}

// without an index, no argument is marked
function buildContent(name: FunctionName, argumentIndex?: number): HTMLElement {
    const { arguments: known, description } = FUNCTIONS[name];
    const current = argumentIndex === undefined ? undefined : known.at(argumentIndex);
    const signature = document.createElement("p");
    const title = document.createElement("span");
    title.className = "cm-functionName";
    title.textContent = name;
    signature.append(title, "(");
    for (const [index, argument] of known.entries()) {
        const part = document.createElement(argument === current ? "strong" : "span");
        part.textContent = writeArgument(argument);
        signature.append(index === 0 ? "" : ", ", part);
    }
    signature.append(")");

    const dom = document.createElement("div");
    dom.className = "cm-hint";
    dom.append(signature);
    for (const paragraph of description) {
        const line = document.createElement("p");
        line.textContent = paragraph;
        dom.append(line);
    }
    return dom;
}
