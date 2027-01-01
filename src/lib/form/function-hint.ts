import { StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap, showTooltip } from "@codemirror/view";
import type { Tooltip } from "@codemirror/view";
import { findCallAt } from "../formula/completion";
import type { Call } from "../formula/completion";
import { ANY_NUMBER, writeParameter } from "../formula/functions";
import type { FormulaFunction } from "../formula/functions";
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
        const isSame = call?.start === shown?.start && call?.argumentIndex === shown?.argumentIndex;
        return isSame && call?.definition === shown?.definition ? shown : call; // the same one is not drawn again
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
            return { pos, end, above: true, create: () => ({ dom: buildContent(definition) }) };
        }
    }
    return null;
}

// above the first line, so that it covers no part of the formula
function buildHint(call: Call): Tooltip {
    return { pos: 0, above: true, create: () => ({ dom: buildContent(call.definition, call.argumentIndex) }) };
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
function buildContent({ name, parameters, description }: FormulaFunction, argumentIndex?: number): HTMLElement {
    const signature = document.createElement("p");
    const title = document.createElement("span");
    title.className = "cm-functionName";
    title.textContent = name;
    signature.append(title, "(");
    for (const [index, parameter] of parameters.entries()) {
        const part = document.createElement(index === argumentIndex ? "strong" : "span");
        part.textContent = writeParameter(parameter);
        signature.append(index === 0 ? "" : ", ", part);
    }
    signature.append(")");

    const dom = document.createElement("div");
    dom.className = "cm-hint";
    dom.append(signature);
    const limited = parameters.filter(({ type }) => type !== ANY_NUMBER);
    const requirements = limited.map((parameter) => `${parameter.name} must be ${parameter.type.requirement}.`);
    for (const paragraph of [...description, ...requirements]) {
        const line = document.createElement("p");
        line.textContent = paragraph;
        dom.append(line);
    }
    return dom;
}
