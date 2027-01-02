import { StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap, showTooltip } from "@codemirror/view";
import type { Tooltip } from "@codemirror/view";
import { findCallAt } from "../formula/completion";
import type { Call } from "../formula/completion";
import { describeArguments, writeArgument } from "../formula/functions";
import { readTokens } from "../formula/tokens";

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
        const names = ["definition", "start", "argumentIndex", "argumentCount"] as const;
        return names.every((name) => call?.[name] === shown?.[name]) ? shown : call; // the same one is not drawn again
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

function findHoverHint({ state }: EditorView, position: number): Tooltip | null {
    if (state.field(shownCall) !== null) {
        return null; // one hint at a time
    }
    for (const token of readTokens(state.doc.toString())) {
        if (token.kind === "function" && token.start <= position && position <= token.end) {
            const { definition, start: pos, end } = token;
            const call = { definition, start: pos, argumentCount: 0 };
            return { pos, end, above: true, create: () => ({ dom: buildContent(call) }) };
        }
    }
    return null;
}

// above the first line, so that it covers no part of the formula
function buildHint(call: Call): Tooltip {
    return { pos: 0, above: true, create: () => ({ dom: buildContent(call) }) };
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
function buildContent({
    definition,
    argumentIndex,
    argumentCount,
}: Omit<Call, "argumentIndex"> & Partial<Call>): HTMLElement {
    const { name, description } = definition;
    const notes = describeArguments(definition, argumentCount);
    const signature = document.createElement("p");
    const title = document.createElement("span");
    title.className = "cm-functionName";
    title.textContent = name;
    signature.append(title, "(");
    for (const [index, note] of notes.entries()) {
        const part = document.createElement(index === argumentIndex ? "strong" : "span");
        part.textContent = writeArgument(note);
        signature.append(index === 0 ? "" : ", ", part);
    }
    signature.append(")");

    const dom = document.createElement("div");
    dom.className = "cm-hint";
    dom.append(signature);
    const limited = notes.filter(({ requirement }) => requirement !== undefined);
    const requirements = limited.map(({ name, requirement }) => `${name} must be ${requirement}.`);
    for (const paragraph of new Set([...description, ...requirements])) {
        const line = document.createElement("p");
        line.textContent = paragraph;
        dom.append(line);
    }
    return dom;
}
