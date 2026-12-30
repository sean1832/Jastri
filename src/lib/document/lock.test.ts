import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings, removeEntry } from "./edits";
import { resolveItemKind } from "./item-kind";
import { readJson } from "./json";
import { canStartItem, keepItemKind, takesPastedItem, toggleLock } from "./lock";
import type { Shape } from "./shape";
import type { Template } from "./template";
import type { JsonValue, ListValue } from "./value";

const DISH: Template = { key: "Dish", name: "Dish", value: readObject('{ "name": "", "price": 0 }'), shape: {} };
const DISHES: Shape = { itemTemplateKey: "Dish" };

function readObject(json: string): Template["value"] {
    const { root } = readJson(json);
    if (root.kind !== "object") {
        throw new Error("The JSON must be an object.");
    }
    return root;
}

function getList(value: JsonValue | undefined): ListValue {
    if (value?.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    return value;
}

function readList(json: string): ListValue {
    return getList(readJson(json).root);
}

/** List of the document after its items are removed one by one. */
function emptyList(document: JastriDocument, isKept: boolean): JastriDocument {
    let edited = document;
    for (const { value } of getList(document.root).items) {
        edited = removeEntry(isKept ? keepItemKind(edited, document.root.id) : edited, value.id);
    }
    return edited;
}

test("turns the lock on and off", () => {
    const locked = toggleLock(buildDocument(readJson("{}")));
    expect(locked.schema.isLocked).toBe(true);
    expect(toggleLock(locked).schema.isLocked).toBe(false);
});

test.each<[string, string, Shape, boolean]>([
    ["texts", '["red"]', {}, true],
    ["no items, with an item type", "[]", { itemKind: "number" }, true],
    ["copies of a template", "[]", DISHES, true],
    ["lists of numbers", "[[1]]", { itemKind: "list", items: { itemKind: "number" } }, true],
    ["lists without an item type", "[[1]]", {}, false],
    ["lists of any type", "[[1]]", { itemKind: "list", items: { itemKind: "mixed" } }, false],
    ["objects", '[{ "a": 1 }]', {}, false],
    ["items that differ", '["red", 1]', {}, false],
    ["nothing at all", "[]", {}, false],
])("tells whether a new item could be filled in, in a list of %s", (_name, json, shape, isPossible) => {
    expect(canStartItem(readList(json), shape, [DISH])).toBe(isPossible);
});

test.each<[string, string, string, Shape, boolean]>([
    ["a text", '"blue"', '["red"]', {}, true],
    ["a null", "null", '["red"]', {}, true],
    ["a number among texts", "5", '["red"]', {}, false],
    ["an object among objects", '{ "b": 2 }', '[{ "a": 1 }]', {}, true],
    ["a text in a mixed list", '"blue"', '["red", 1]', {}, false],
    ["a copy", '{ "name": "Pie", "price": 5 }', "[]", DISHES, true],
    ["a copy that lacks a field", '{ "name": "Pie" }', "[]", DISHES, true],
    ["a copy with an extra field", '{ "name": "Pie", "note": "" }', "[]", DISHES, false],
    ["a null among copies", "null", "[]", DISHES, true],
])("tells whether %s can be pasted", (_name, pasted, json, shape, isTaken) => {
    expect(takesPastedItem(readJson(pasted).root, readList(json), shape, [DISH])).toBe(isTaken);
});

test("keeps the item type of a list that loses its last item", () => {
    const document = buildDocument(readJson('["red", "blue"]'));
    const kindOf = ({ root, schema }: JastriDocument): string => {
        return resolveItemKind(getList(root), schema.rootShape, schema.templates);
    };
    expect(kindOf(emptyList(document, true))).toBe("text");
    expect(kindOf(emptyList(document, false))).toBe("mixed");
});

test("leaves a mixed list and a list with an item type as they are", () => {
    const mixed = buildDocument(readJson('["red", 1]'));
    expect(keepItemKind(mixed, mixed.root.id)).toBe(mixed);

    const document = buildDocument(readJson("[1]"));
    const typed = changeSettings(document, document.root.id, { itemKind: "number" });
    expect(keepItemKind(typed, typed.root.id)).toBe(typed);
});

test("gives no item type to lists that share their settings but not their type", () => {
    const document = buildDocument(readJson('[["red"], [1]]'));
    const typed = changeSettings(document, document.root.id, { itemKind: "list" });
    const { value } = getList(typed.root).items[0];
    expect(keepItemKind(typed, value.id)).toBe(typed);
});
