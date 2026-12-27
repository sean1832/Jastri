import { expect, test } from "vitest";
import { addItem, replaceValue } from "./edits";
import { readJson, writeJson } from "./json";
import { buildId, copyValue } from "./value";
import type { JsonValue } from "./value";

test("leaves the original as it was when its copy is edited", () => {
    const file = readJson('[{"a": 1}]');
    const copy = copyValue(findOnlyValue(file.root));
    const added = addItem(file.root, file.root.id, 1, copy);
    const root = replaceValue(added, findOnlyValue(copy).id, { kind: "number", id: buildId(), text: "9" });
    expect(writeJson({ ...file, root })).toBe('[{"a": 1}, {"a": 9}]');
});

test("indents a copy for the level it is added to", () => {
    const text = '[\n  [\n    {\n      "a": [\n        1\n      ]\n    }\n  ]\n]';
    expect(addCopy(text, (root) => findOnlyValue(findOnlyValue(root)))).toBe(
        '[\n  [\n    {\n      "a": [\n        1\n      ]\n    }\n  ],\n  {\n    "a": [\n      1\n    ]\n  }\n]',
    );
});

test("keeps a copy on one line when the original is on one line", () => {
    expect(addCopy('[\n  { "a":1, "b": [1,2] }\n]', findOnlyValue)).toBe(
        '[\n  { "a":1, "b": [1,2] },\n  { "a":1, "b": [1,2] }\n]',
    );
});

test("copies numbers and escapes as written, without comments", () => {
    expect(addCopy('[\n  {\n    // tax\n    "caf\\u00e9" /* key */: 1.0, // old\n    "b":"a\\/b"\n  }\n]', findOnlyValue)).toBe(
        '[\n  {\n    // tax\n    "caf\\u00e9" /* key */: 1.0, // old\n    "b":"a\\/b"\n  },\n' +
            '  {\n    "caf\\u00e9":1.0,\n    "b":"a\\/b"\n  }\n]',
    );
});

// adds a copy of the found value to the end of the root list
function addCopy(text: string, find: (root: JsonValue) => JsonValue): string {
    const file = readJson(text);
    const root = addItem(file.root, file.root.id, 1, copyValue(find(file.root)));
    return writeJson({ ...file, root });
}

function findOnlyValue(container: JsonValue): JsonValue {
    if (container.kind === "group" && container.fields.length === 1) {
        return container.fields[0].value;
    }
    if (container.kind === "list" && container.items.length === 1) {
        return container.items[0].value;
    }
    throw new Error("The value must be a group or list with one entry.");
}
