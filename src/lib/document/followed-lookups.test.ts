import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { replaceValue } from "./edits";
import { followLookups } from "./followed-lookups";
import { readJson } from "./json";
import { EVERY_ITEM, findShape } from "./shape";
import type { Place, Shape } from "./shape";
import type { Entry, JsonValue } from "./value";

const ORDER = '{ "lines": [{ "name": "Tea", "size": "L" }, { "name": "Coffee", "size": "L" }], "total": 0 }';

function readOrder(formula: string, json = ORDER): JastriDocument {
    const document = buildDocument(readJson(json));
    const rootShape: Shape = { fields: new Map([["total", { formula }]]) };
    return { ...document, schema: { ...document.schema, rootShape } };
}

function findId(root: JsonValue, steps: readonly (string | number)[]): number {
    let value = root;
    for (const step of steps) {
        const entries: readonly Entry[] =
            value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
        const entry = entries.find((other, index) => ("key" in other ? other.key : index) === step);
        if (entry === undefined) {
            throw new Error(`The value must be there: ${steps.join(" > ")}.`);
        }
        value = entry.value;
    }
    return value.id;
}

// one letter after the other, in one undo step
function type(start: JastriDocument, steps: readonly (string | number)[], texts: readonly string[]): JastriDocument {
    const id = findId(start.root, steps);
    let before = start;
    for (const text of texts) {
        const after = replaceValue(before, id, { kind: "text", id, text });
        before = followLookups({ start, before, after });
    }
    return before;
}

function readFormula({ schema }: JastriDocument, place: Place = ["total"]): string | undefined {
    return findShape(schema.rootShape, place)?.formula;
}

test("changes a lookup along with the text of its item", () => {
    const order = readOrder('lines[name: "Tea", size: "L"].price * 2');
    expect(readFormula(type(order, ["lines", 0, "name"], ["Te", "Teapot"]))).toBe(
        'lines[name: "Teapot", size: "L"].price * 2',
    );
    expect(readFormula(type(order, ["lines", 0, "size"], [""]))).toBe('lines[name: "Tea", size: ""].price * 2');
});

test("still knows the item when another one has the same text on the way", () => {
    const order = readOrder('lines[name: "Tea"].price');
    expect(readFormula(type(order, ["lines", 0, "name"], ["Coffee", "Coffees"]))).toBe('lines[name: "Coffees"].price');
    expect(readFormula(type(order, ["lines", 1, "name"], ["Tea", "Teas"]))).toBe('lines[name: "Tea"].price');
    expect(readFormula(type(order, ["lines", 0, "name"], ["Teas", "Tea"]))).toBe('lines[name: "Tea"].price');
});

test("keeps a lookup that found no single item, and one by a field or an index", () => {
    for (const formula of [
        'lines[size: "L"].price',
        "lines[name: drink].price",
        "lines[0].price",
        'lines[name: "Tea"',
    ]) {
        const order = readOrder(formula);
        const typed = type(order, ["lines", 0, "size"], ["M"]);
        expect(readFormula(type(typed, ["lines", 0, "name"], ["Cocoa"]))).toBe(formula);
    }
});

test("keeps a formula that the same edit changes", () => {
    const order = readOrder('lines[name: "Tea"].price');
    const id = findId(order.root, ["lines", 0, "name"]);
    const edited = replaceValue(order, id, { kind: "text", id, text: "Cocoa" });
    const rootShape: Shape = { fields: new Map([["total", { formula: 'lines[name: "Tea"].price + 1' }]]) };
    const after = { ...edited, schema: { ...edited.schema, rootShape } };
    expect(followLookups({ start: order, before: order, after })).toBe(after);
});

test("keeps a formula that the user changed in the same undo step", () => {
    const start = readOrder('lines[name: "Tea"].price');
    const rootShape: Shape = { fields: new Map([["total", { formula: "2" }]]) };
    const before = { ...start, schema: { ...start.schema, rootShape } };
    const id = findId(start.root, ["total"]);
    const after = replaceValue(before, id, { kind: "number", id, text: "2" });
    expect(followLookups({ start, before, after })).toBe(after);
});

test("changes a lookup in the lookup of another list", () => {
    const json = '{ "orders": [{ "id": "A", "lines": [{ "name": "Tea" }] }], "total": 0 }';
    const order = readOrder('orders[id: "A"].lines[name: "Tea"].price', json);
    const typed = type(order, ["orders", 0, "id"], ["B"]);
    expect(readFormula(type(typed, ["orders", 0, "lines", 0, "name"], ["Cocoa"]))).toBe(
        'orders[id: "B"].lines[name: "Cocoa"].price',
    );
});

test("keeps the formula that the items of a list share", () => {
    const json = '[{ "lines": [{ "name": "Tea" }], "total": 0 }, { "lines": [{ "name": "Tea" }], "total": 0 }]';
    const document = buildDocument(readJson(json));
    const formula = 'lines[name: "Tea"].price';
    const rootShape: Shape = { items: { fields: new Map([["total", { formula }]]) } };
    const list = { ...document, schema: { ...document.schema, rootShape } };
    expect(readFormula(type(list, [0, "lines", 0, "name"], ["Cocoa"]), [EVERY_ITEM, "total"])).toBe(formula);
});
