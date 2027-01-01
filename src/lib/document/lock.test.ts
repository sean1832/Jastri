import { expect, test } from "vitest";
import { buildDocument } from "./document";
import { readJson } from "./json";
import { canStartItem, takesPastedItem, toggleLock } from "./lock";
import type { Shape } from "./shape";
import type { Template } from "./template";
import type { ListValue } from "./value";

const DISH: Template = { key: "Dish", name: "Dish", value: readObject('{ "name": "", "price": 0 }'), shape: {} };
const DISHES: Shape = { itemTemplateKey: "Dish" };

function readObject(json: string): Template["value"] {
    const { root } = readJson(json);
    if (root.kind !== "object") {
        throw new Error("The JSON must be an object.");
    }
    return root;
}

function readList(json: string): ListValue {
    const { root } = readJson(json);
    if (root.kind !== "list") {
        throw new Error("The JSON must be a list.");
    }
    return root;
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
    ["a text in a list without an item type", '"blue"', "[]", {}, false],
    ["a copy", '{ "name": "Pie", "price": 5 }', "[]", DISHES, true],
    ["a copy that lacks a field", '{ "name": "Pie" }', "[]", DISHES, true],
    ["a copy with an extra field", '{ "name": "Pie", "note": "" }', "[]", DISHES, false],
    ["a null among copies", "null", "[]", DISHES, true],
])("tells whether %s can be pasted", (_name, pasted, json, shape, isTaken) => {
    expect(takesPastedItem(readJson(pasted).root, readList(json), shape, [DISH])).toBe(isTaken);
});
