import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Shape } from "../document/shape";
import type { Entry, ListValue, ObjectValue } from "../document/value";
import { buildCount, buildLabel, buildSummary } from "./entry-labels";

function readContainer(text: string): ObjectValue | ListValue {
    const { root } = readJson(text);
    if (root.kind !== "object" && root.kind !== "list") {
        throw new Error("test data must be an object or list");
    }
    return root;
}

function readLabels(text: string): readonly string[] {
    const container = readContainer(text);
    const entries: readonly Entry[] = container.kind === "object" ? container.fields : container.items;
    return entries.map((entry, index) => buildLabel(entry, index));
}

test("labels a field with its key", () => {
    expect(readLabels('{"price": 4, "": 1}')).toEqual(["price", '""']);
});

test("labels an item with its first filled text, or its number", () => {
    const text = '[{"id": 7, "note": "", "name": "Flat white"}, {"id": 8}, [1], "tea"]';
    expect(readLabels(text)).toEqual(["Flat white", "Item 2", "Item 3", "4"]);
});

test("leaves a UUID out of the label and the preview of an item", () => {
    const id = '"id": "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70"';
    expect(readLabels(`[{ ${id}, "name": "Pie" }, { ${id} }]`)).toEqual(["Pie", "Item 2"]);
    expect(buildSummary(readContainer(`{ ${id}, "name": "Pie", "price": 4 }`), true)).toBe("price: 4");
    expect(buildSummary(readContainer(`{ ${id} }`), true)).toBe("");
});

test("leaves any field with the type ID out too", () => {
    const list = readContainer('[{ "code": "V1StGXR8_Z5jdHi6B-myT", "name": "Pie", "price": 4 }]');
    const shape: Shape = { fields: new Map([["code", { textType: "identifier" }]]) };
    const [pie] = list.kind === "list" ? list.items : [];
    expect(buildLabel(pie, 0, "Dish", shape)).toBe("Pie");
    expect(buildLabel(pie, 0, "Dish")).toBe("V1StGXR8_Z5jdHi6B-myT");
    expect(pie.value.kind === "object" && buildSummary(pie.value, true, undefined, shape)).toBe("price: 4");
});

test("numbers an item by the name of its template", () => {
    const list = readContainer('[{"price": 0}]');
    expect(list.kind === "list" && buildLabel(list.items[0], 0, "Dish")).toBe("Dish 1");
});

test("names the template that a list follows", () => {
    expect(buildSummary(readContainer("[1, 2]"), false, "Dish")).toBe("Dish");
});

test("counts the fields and items of an object or list", () => {
    expect(buildCount(readContainer('{"a": 1}'))).toBe("1 field");
    expect(buildCount(readContainer("[1, 2]"))).toBe("2 items");
    expect(buildCount(readContainer("[]"))).toBe("0 items");
});

test("previews the first values of an item, without its label", () => {
    const text = '{"name": "Tee", "price": 39.0, "tags": [1], "gone": null, "isNew": true, "size": "S", "sku": "T-1"}';
    expect(buildSummary(readContainer(text), true)).toBe("price: 39.0, isNew: true, size: S");
    expect(buildSummary(readContainer('{"tags": []}'), true)).toBe("");
    expect(buildSummary(readContainer(text), false)).toBe("");
});
