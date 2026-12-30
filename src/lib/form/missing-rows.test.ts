import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson, writeJson } from "../document/json";
import { clearField } from "../document/missing-fields";
import type { ObjectValue } from "../document/value";
import { MissingRows } from "./missing-rows";
import type { ObjectRows } from "./missing-rows";

const DISH = readObject('{ "name": "None", "price": 5, "size": { "cm": 20 } }');

test("shows missing fields at their place, a box empty and an object as in the template", () => {
    const rows = new MissingRows().build(readObject('{ "price": 1, "note": "" }'), DISH);
    expect(listKeys(rows)).toEqual(["name?", "price", "note", "size?"]);
    expect(rows.entries[0].value).toMatchObject({ kind: "text", text: "" });
    expect(rows.entries[3].value).toMatchObject({ kind: "object", fields: [{ key: "cm", value: { text: "20" } }] });
});

test("keeps the same row for a missing field from one edit to the next, and once it is filled", () => {
    const missingRows = new MissingRows();
    const object = readObject('{ "price": 1 }');
    const [name] = missingRows.build(object, DISH).entries;
    expect(missingRows.build({ ...object }, DISH).entries[0]).toBe(name);

    const filled = { ...object, fields: [{ key: "name", value: name.value }, ...object.fields] };
    const rows = missingRows.build(filled, DISH);
    expect(rows.entries[0].value.id).toBe(name.value.id);
    expect(rows.missingIds.has(name.value.id)).toBe(false);
});

test("shows a new row once a filled field has another name, and leaves the others in place", () => {
    const missingRows = new MissingRows();
    const object = readObject('{ "price": 1, "size": {} }');
    const [name] = missingRows.build(object, DISH).entries;
    const renamed = { ...object, fields: [{ key: "title", value: name.value }, ...object.fields] };
    const rows = missingRows.build(renamed, DISH);
    expect(listKeys(rows)).toEqual(["title", "name?", "price", "size"]);
    expect(new Set(rows.entries.map(({ value }) => value.id)).size).toBe(4);
});

test("keeps the row of a cleared field, at its place between the others", () => {
    const pie = buildDocument(readJson('{ "price": 1, "note": "", "name": "Pie" }'));
    const [price] = pie.root.kind === "object" ? pie.root.fields : [];
    const clearing = clearField(pie, price.value.id);
    if (clearing?.document.root.kind !== "object") {
        throw new Error("The price must be cleared.");
    }
    const missingRows = new MissingRows();
    missingRows.keep(clearing.clearedField);
    const rows = missingRows.build(clearing.document.root, DISH);
    expect(writeJson(clearing.document)).toBe('{ "note": "", "name": "Pie" }');
    expect(listKeys(rows)).toEqual(["price?", "note", "name", "size?"]);
    expect(rows.entries[0].value.id).toBe(price.value.id);
});

test("shows a new row once a field that was filled goes to another object", () => {
    const missingRows = new MissingRows();
    const object = readObject('{ "price": 1, "size": {} }');
    const [name] = missingRows.build(object, DISH).entries;
    missingRows.forget(name.value.id);
    const rows = missingRows.build(object, DISH);
    expect(listKeys(rows)).toEqual(["name?", "price", "size"]);
    expect(rows.entries[0].value.id).not.toBe(name.value.id);
});

function listKeys({ entries, missingIds }: ObjectRows): string[] {
    return entries.map((entry) => {
        const key = "key" in entry ? entry.key : "";
        return missingIds.has(entry.value.id) ? `${key}?` : key;
    });
}

function readObject(text: string): ObjectValue {
    const { root } = readJson(text);
    if (root.kind !== "object") {
        throw new Error("The text must be an object.");
    }
    return root;
}
