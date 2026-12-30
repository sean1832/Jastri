import { Text } from "@codemirror/state";
import { expect, test } from "vitest";
import { findValueRanges, readJson } from "../document/json";
import { findFoldableGroups } from "./folding";
import { writeEditorText } from "./line-breaks";

// text that would be hidden in each group
function findHidden(fileText: string): string[] {
    const editorText = writeEditorText(fileText);
    const text = Text.of(editorText.split("\n"));
    const groups = findFoldableGroups(text, fileText, findValueRanges(readJson(fileText)));
    return groups.map(({ from, to }) => editorText.slice(from, to));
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
