import { foldedRanges } from "@codemirror/language";
import { EditorState, Text } from "@codemirror/state";
import type { TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { expect, test } from "vitest";
import { findValueRanges, readJson, writeJson } from "../document/json";
import type { JsonFile } from "../document/json";
import { applyIndentation } from "../document/spacing";
import { findTextChange } from "../document/text-change";
import { collapseAll, findFoldableGroups, folding, readFoldedIds, showFoldableGroups } from "./folding";
import { writeEditorText } from "./line-breaks";

// text that would be hidden in each group
function findHidden(fileText: string): string[] {
    const editorText = writeEditorText(fileText);
    const text = Text.of(editorText.split("\n"));
    const groups = findFoldableGroups(text, fileText, findValueRanges(readJson(fileText)));
    return groups.map(({ from, to }) => editorText.slice(from, to));
}

// the part of an editor that folding needs, as there is no page to draw it on
function buildEditor(text: string): EditorView {
    const editor = {
        state: EditorState.create({ doc: text, extensions: [folding] }),
        hasFocus: false,
        dispatch: (change: TransactionSpec) => {
            editor.state = editor.state.update(change).state;
        },
    };
    return editor as unknown as EditorView;
}

function showGroups(editor: EditorView, file: JsonFile, foldedIds: ReadonlySet<number>): void {
    const groups = findFoldableGroups(editor.state.doc, writeJson(file), findValueRanges(file));
    showFoldableGroups(editor, groups, foldedIds);
}

function readHiddenTexts(state: EditorState): string[] {
    const texts: string[] = [];
    for (const cursor = foldedRanges(state).iter(); cursor.value !== null; cursor.next()) {
        texts.push(state.sliceDoc(cursor.from, cursor.to));
    }
    return texts;
}

test("collapses groups and lists on several lines, and no others", () => {
    const text = '{\n  "ports": [80, 443],\n  "server": {\n    "host": "{ [" // }\n  },\n  "empty": {}\n}\n';
    expect(findHidden(text)).toEqual([text.slice(1, text.lastIndexOf("}")), '\n    "host": "{ [" // }\n  ']);
    expect(findHidden('{"a": [1, {"b": 2}]}')).toEqual([]);
    expect(findHidden('"[\\n]"')).toEqual([]);
});

test("finds the same groups in a file with \\r\\n line breaks", () => {
    const text = '{\n  "a": [\n    1,\n    {\n      "b": 2\n    }\n  ]\n}\n';
    expect(findHidden(text.replaceAll("\n", "\r\n"))).toEqual(findHidden(text));
    expect(findHidden(text)).toHaveLength(3);
});

test("keeps the same parts collapsed after most of the text was replaced", () => {
    const file = readJson('{\n  "a": [\n    1,\n    {\n      "b": 2\n    }]\n}\n');
    const editor = buildEditor(writeJson(file));
    showGroups(editor, file, new Set());
    collapseAll(editor);
    const foldedIds = readFoldedIds(editor.state);
    expect(foldedIds.size).toBe(2);

    const newFile = applyIndentation(file, "    ");
    const change = findTextChange(writeJson(file), writeJson(newFile));
    editor.dispatch({ changes: change ?? undefined });
    showGroups(editor, newFile, foldedIds);
    expect(readHiddenTexts(editor.state)).toEqual([
        '\n        1,\n        {\n            "b": 2\n        }',
        '\n            "b": 2\n        ',
    ]);
});
