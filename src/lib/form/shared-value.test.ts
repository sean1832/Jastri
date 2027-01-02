import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson } from "../document/json";
import type { Shape } from "../document/shape";
import { getFieldType } from "./field-types";
import type { FieldType } from "./field-types";
import { findSelectedValues } from "./selected-value";
import { findSharedValue } from "./shared-value";
import type { SharedValue } from "./shared-value";

test("gives the value that all rows have, with the id of the first", () => {
    const shared = readSharedValue('{ "price": 4, "count": 4 }');
    expect(shared).toMatchObject({ value: { kind: "number", text: "4" }, isMixed: false });
});

test.each([
    ["numbers", '{ "price": 4, "count": 5 }', { kind: "number", text: "0" }],
    ["texts", '{ "name": "Ada", "city": "" }', { kind: "text", text: "" }],
    ["booleans", '{ "isOpen": true, "isFull": false }', { kind: "boolean", isTrue: false }],
])("gives an unfilled value for %s that differ", (_name, json, value) => {
    expect(readSharedValue(json)).toMatchObject({ value, isMixed: true });
});

test("counts a cleared number as another value", () => {
    const limited = { minimum: "0" };
    const shared = readSharedValue('{ "price": null, "count": 5 }', { price: limited, count: limited });
    expect(shared).toMatchObject({ value: { kind: "number" }, isMixed: true });
});

test.each<[string, string, Record<string, Shape>]>([
    ["values of different types", '{ "price": 4, "name": "4" }', {}],
    ["objects", '{ "size": {}, "box": {} }', {}],
    ["lists", '{ "lines": [], "tags": [] }', {}],
    ["nulls", '{ "a": null, "b": null }', {}],
    ["IDs", '{ "a": "1", "b": "2" }', { a: { textType: "identifier" }, b: { textType: "identifier" } }],
    ["a unique field", '{ "a": "1", "b": "2" }', { a: { isUnique: true } }],
    ["the result of a formula", '{ "price": 4, "total": 8 }', { total: { formula: "price * 2" } }],
    [
        "choices with different options",
        '{ "a": "red", "b": "S" }',
        { a: { textType: "choice", options: ["red"] }, b: { textType: "choice", options: ["S"] } },
    ],
])("gives nothing for %s", (_name, json, shapes) => {
    expect(readSharedValue(json, shapes)).toBeUndefined();
});

test("takes choices with the same options", () => {
    const choice: Shape = { textType: "choice", options: ["S", "M"] };
    expect(readSharedValue('{ "a": "S", "b": "M" }', { a: choice, b: choice })?.isMixed).toBe(true);
});

// of every field in the object
function readSharedValue(json: string, shapes: Readonly<Record<string, Shape>> = {}): SharedValue | undefined {
    const document = buildDocument(readJson(json));
    const { root } = document;
    const ids = new Set(root.kind === "object" ? root.fields.map(({ value }) => value.id) : []);
    const schema = { ...document.schema, rootShape: { fields: new Map(Object.entries(shapes)) } };
    const selected = findSelectedValues({ root, schema }, ids);
    const types = new Set(selected.map(({ value, shape }): FieldType => getFieldType(value, shape)));
    return findSharedValue(selected, types.size === 1 ? [...types][0] : undefined);
}
