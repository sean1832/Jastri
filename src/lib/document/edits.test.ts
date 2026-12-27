import { expect, test } from "vitest";
import { addField, addItem, findParent, moveEntry, removeEntry, renameField, replaceValue } from "./edits";
import { readJson, writeJson } from "./json";
import { buildId } from "./value";
import type { JsonValue } from "./value";

const SHOP = '{\n  // in dollars\n  "price": 1.0, // with tax\n  "stock": 3,\n  "tags": ["a", "b", "c"]\n}\n';

test("replaces a value and keeps its id", () => {
    const file = readJson(SHOP);
    const price = findValue(file.root, "price");
    const root = replaceValue(file.root, price.id, buildNumber("2.50"));
    expect(findValue(root, "price").id).toBe(price.id);
    expect(writeJson({ ...file, root })).toBe(SHOP.replace("1.0", "2.50"));
});

test("shares every part that did not change", () => {
    const { root } = readJson(SHOP);
    const edited = replaceValue(root, findValue(root, "price").id, buildNumber("2"));
    expect(edited).not.toBe(root);
    expect(findValue(edited, "tags")).toBe(findValue(root, "tags"));
});

test("leaves the old root as it was", () => {
    const file = readJson(SHOP);
    removeEntry(file.root, findValue(file.root, "price").id);
    expect(writeJson(file)).toBe(SHOP);
});

test("renames a field and keeps its place and comments", () => {
    expect(editFile(SHOP, (root) => renameField(root, findValue(root, "price").id, "cost"))).toBe(
        SHOP.replace("price", "cost"),
    );
});

test("renames a field back to the exact key of the file", () => {
    const text = '{ "caf\\u00e9": 1 }';
    const { root } = readJson(text);
    if (root.kind !== "group") {
        throw new Error("Text must hold a group.");
    }
    const { key, keySource, value } = root.fields[0];
    const back = (renamed: JsonValue) => renameField(renamed, value.id, key, keySource);
    expect(writeJson({ ...readJson(text), root: back(renameField(root, value.id, "bar")) })).toBe(text);
});

test("removes a field with its comments", () => {
    expect(editFile(SHOP, (root) => removeEntry(root, findValue(root, "price").id))).toBe(
        '{\n  "stock": 3,\n  "tags": ["a", "b", "c"]\n}\n',
    );
});

test("moves a field with its comments", () => {
    expect(editFile(SHOP, (root) => moveEntry(root, findValue(root, "price").id, 1))).toBe(
        '{\n  "stock": 3,\n  // in dollars\n  "price": 1.0, // with tax\n  "tags": ["a", "b", "c"]\n}\n',
    );
});

test("adds a field at an index", () => {
    expect(editFile('{\n  "a": 1\n}', (root) => addField(root, root.id, 0, "new", buildNumber("0")))).toBe(
        '{\n  "new": 0,\n  "a": 1\n}',
    );
});

test.each([
    ["adds an item in front", (root: JsonValue) => addItem(root, root.id, 0, buildNumber("0")), "[0, 1, 2, 3]"],
    ["adds an item at the end", (root: JsonValue) => addItem(root, root.id, 3, buildNumber("4")), "[1, 2, 3, 4]"],
    ["removes the first item", (root: JsonValue) => removeEntry(root, findItem(root, 0).id), "[2, 3]"],
    ["removes the last item", (root: JsonValue) => removeEntry(root, findItem(root, 2).id), "[1, 2]"],
    ["moves the last item to the front", (root: JsonValue) => moveEntry(root, findItem(root, 2).id, 0), "[3, 1, 2]"],
    ["moves the first item to the end", (root: JsonValue) => moveEntry(root, findItem(root, 0).id, 2), "[2, 3, 1]"],
])("%s and keeps the spaces even", (_name, edit, expected) => {
    expect(editFile("[1, 2, 3]", edit)).toBe(expected);
});

test("closes up a group once its last field is removed", () => {
    expect(editFile('{\n  "a": 1\n}\n', (root) => removeEntry(root, findValue(root, "a").id))).toBe("{}\n");
});

test("returns the same root when there is nothing to change", () => {
    const { root } = readJson(SHOP);
    const missingId = buildId();
    expect(moveEntry(root, findValue(root, "price").id, 0)).toBe(root);
    expect(removeEntry(root, missingId)).toBe(root);
    expect(replaceValue(root, missingId, buildNumber("1"))).toBe(root);
});

test("finds the group or list that holds a value", () => {
    const { root } = readJson(SHOP);
    const tags = findValue(root, "tags");
    expect(findParent(root, findItem(tags, 1).id)).toBe(tags);
    expect(findParent(root, root.id)).toBeUndefined();
});

function editFile(text: string, edit: (root: JsonValue) => JsonValue): string {
    const file = readJson(text);
    return writeJson({ ...file, root: edit(file.root) });
}

function findValue(group: JsonValue, key: string): JsonValue {
    if (group.kind === "group") {
        for (const field of group.fields) {
            if (field.key === key) {
                return field.value;
            }
        }
    }
    throw new Error(`The group must have the key ${key}.`);
}

function findItem(list: JsonValue, index: number): JsonValue {
    if (list.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    return list.items[index].value;
}

function buildNumber(text: string): JsonValue {
    return { kind: "number", id: buildId(), text };
}
