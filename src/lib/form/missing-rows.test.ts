import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Field, ObjectValue } from "../document/value";
import { buildObjectRows } from "./missing-rows";
import type { ObjectRows } from "./missing-rows";

const DISH = readObject('{ "name": "None", "price": 5, "size": { "cm": 20 } }');

test("shows missing fields at their place, a box empty and an object as in the template", () => {
    const rows = buildObjectRows(readObject('{ "price": 1, "note": "" }'), DISH, new WeakMap());
    expect(listKeys(rows)).toEqual(["name?", "price", "note", "size?"]);
    expect(rows.entries[0].value).toMatchObject({ kind: "text", text: "" });
    expect(rows.entries[3].value).toMatchObject({ kind: "object", fields: [{ key: "cm", value: { text: "20" } }] });
});

test("keeps the same row for a missing field from one edit to the next, and once it is filled", () => {
    const drafts = new WeakMap<Field, Field>();
    const object = readObject('{ "price": 1 }');
    const [name] = buildObjectRows(object, DISH, drafts).entries;
    expect(buildObjectRows({ ...object }, DISH, drafts).entries[0]).toBe(name);

    const filled = { ...object, fields: [{ key: "name", value: name.value }, ...object.fields] };
    const rows = buildObjectRows(filled, DISH, drafts);
    expect(rows.entries[0].value.id).toBe(name.value.id);
    expect(rows.missingIds.has(name.value.id)).toBe(false);
});

test("shows a new row once a filled field has another name, and leaves the others in place", () => {
    const drafts = new WeakMap<Field, Field>();
    const object = readObject('{ "price": 1, "size": {} }');
    const [name] = buildObjectRows(object, DISH, drafts).entries;
    const renamed = { ...object, fields: [{ key: "title", value: name.value }, ...object.fields] };
    const rows = buildObjectRows(renamed, DISH, drafts);
    expect(listKeys(rows)).toEqual(["title", "name?", "price", "size"]);
    expect(new Set(rows.entries.map(({ value }) => value.id)).size).toBe(4);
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
