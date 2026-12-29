import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Entry, GroupValue, ListValue } from "../document/value";
import { buildLabel, buildSummary } from "./entry-labels";

function readContainer(text: string): GroupValue | ListValue {
    const { root } = readJson(text);
    if (root.kind !== "group" && root.kind !== "list") {
        throw new Error("test data must be a group or list");
    }
    return root;
}

function readLabels(text: string): readonly string[] {
    const container = readContainer(text);
    const entries: readonly Entry[] = container.kind === "group" ? container.fields : container.items;
    return entries.map((entry, index) => buildLabel(entry, index));
}

test("labels a field with its key", () => {
    expect(readLabels('{"price": 4, "": 1}')).toEqual(["price", '""']);
});

test("labels an item with its first filled text, or its number", () => {
    const text = '[{"id": 7, "note": "", "name": "Flat white"}, {"id": 8}, [1], "tea"]';
    expect(readLabels(text)).toEqual(["Flat white", "Item 2", "Item 3", "4"]);
});

test("numbers an item by the name of its template", () => {
    const list = readContainer('[{"price": 0}]');
    expect(list.kind === "list" && buildLabel(list.items[0], 0, "Dish")).toBe("Dish 1");
});

test("names the template that a list follows", () => {
    expect(buildSummary(readContainer("[1, 2]"), false, "Dish")).toBe("2 items, Dish");
});

test("counts the fields and items of a group or list", () => {
    expect(buildSummary(readContainer('{"a": 1}'), false)).toBe("1 field");
    expect(buildSummary(readContainer("[1, 2]"), false)).toBe("2 items");
    expect(buildSummary(readContainer("[]"), true)).toBe("0 items");
});

test("previews the first values of an item, without its label", () => {
    const text = '{"name": "Tee", "price": 39.0, "tags": [1], "gone": null, "isNew": true, "size": "S", "sku": "T-1"}';
    expect(buildSummary(readContainer(text), true)).toBe("price: 39.0, isNew: true, size: S");
    expect(buildSummary(readContainer('{"tags": []}'), true)).toBe("1 field");
});

test("previews the values with the labels of their fields", () => {
    const shape = { fields: new Map([["price", { label: "Price in AUD" }]]) };
    const dish = readContainer('{"name": "Tee", "price": 39, "size": "S"}');
    expect(buildSummary(dish, true, undefined, shape)).toBe("Price in AUD: 39, size: S");
});
