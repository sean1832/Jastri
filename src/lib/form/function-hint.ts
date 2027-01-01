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
    readonly description: string;
}

/** What a function does, for the user. */
interface FunctionDescription {
    readonly arguments: readonly Argument[];
    readonly description: string;
}

const FUNCTIONS: Readonly<Record<FunctionName, FunctionDescription>> = {
    sqrt: {
        arguments: [{ name: "number", description: "Number to take the root of. It must be 0 or more." }],
        description: "Gives the square root of a number.",
    },
    round: {
        arguments: [
            { name: "number", description: "Number to round." },
            { name: "decimals", defaultValue: "0", description: "Decimals to keep. 0 gives a whole number." },
        ],
        description: "Rounds a number. Halves go away from zero, so 2.5 becomes 3.",
    },
};

const LOOK = EditorView.theme({
    // the one under the pointer is inside a tooltip
    ".cm-tooltip.cm-functionHint, .cm-tooltip:has(> .cm-functionHint)": {
        maxWidth: "min(320px, 90vw)",
        padding: "0",
        border: "1px solid var(--color-border)",
        borderRadius: "4px",
        backgroundColor: "var(--color-popover)",
        color: "var(--color-popover-foreground)",
        boxShadow: "var(--shadow-menu)",
        fontSize: "var(--text-sm)",
        lineHeight: "1.4",
    },
    ".cm-functionHint > p": { margin: "0", padding: "4px 8px" },
    ".cm-functionHint > p:first-child": {
        borderBottom: "1px solid var(--color-border)",
        fontFamily: "var(--font-mono)",
    },
    ".cm-functionHint > p:nth-child(n + 3)": { paddingTop: "0" },
    ".cm-functionHint strong": { color: "var(--color-link)" },
});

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
    LOOK,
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
    signature.append(`${name}(`);
    for (const [index, argument] of known.entries()) {
        const part = document.createElement(argument === current ? "strong" : "span");
        part.textContent = writeArgument(argument);
        signature.append(index === 0 ? "" : ", ", part);
    }
    signature.append(")");

    const dom = document.createElement("div");
    dom.className = "cm-functionHint";
    dom.append(signature);
    for (const text of [current?.description, description]) {
        if (text !== undefined) {
            const line = document.createElement("p");
            line.textContent = text;
            dom.append(line);
        }
    }
    return dom;
}
