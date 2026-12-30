import { insertNewlineAndIndent } from "@codemirror/commands";
import { getIndentation, indentUnit } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { expect, test } from "vitest";
import { buildJsonIndentation } from "./json-indentation";

/** State of an editor. The cursor is at the `|` of the text. */
function buildState(text: string, unit = "    ", hasLevels = true): EditorState {
    return EditorState.create({
        doc: text.replace("|", ""),
        selection: { anchor: Math.max(0, text.indexOf("|")) },
        extensions: [buildJsonIndentation(hasLevels), indentUnit.of(unit)],
    });
}

function pressEnter(text: string, unit?: string, hasLevels?: boolean): string {
    let state = buildState(text, unit, hasLevels);
    insertNewlineAndIndent({ state, dispatch: (transaction) => (state = transaction.state) });
    const { head } = state.selection.main;
    return `${state.sliceDoc(0, head)}|${state.sliceDoc(head)}`;
}

test("indents a new line inside brackets, and keeps the indentation after a value", () => {
    expect(pressEnter('{\n    "a": [|\n}')).toBe('{\n    "a": [\n        |\n}');
    expect(pressEnter("{ // note|\n}")).toBe("{ // note\n    |\n}");
    expect(pressEnter('{\n\t"a": 1,|\n}', "\t")).toBe('{\n\t"a": 1,\n\t|\n}');
});

test("starts a new line at the left edge in a file without indentation", () => {
    expect(pressEnter('{\n"a": [|]\n}', "  ", false)).toBe('{\n"a": [\n|\n]\n}');
});

test("puts the closing bracket on a line of its own", () => {
    expect(pressEnter('{\n    "a": {|}\n}')).toBe('{\n    "a": {\n        |\n    }\n}');
});

test("moves a closing bracket back under the line that opened it", () => {
    expect(getIndentation(buildState('{\n    "a": 1\n    }'), 15)).toBe(0);
    expect(getIndentation(buildState('{\n    "a": [\n\n        ]'), 16)).toBe(4);
    expect(getIndentation(buildState('{\n    "a": 1\n    2'), 15)).toBeNull();
});
