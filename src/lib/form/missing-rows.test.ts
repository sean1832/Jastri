import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Field, GroupValue } from "../document/value";
import { buildGroupRows } from "./missing-rows";
import type { GroupRows } from "./missing-rows";

const DISH = readGroup('{ "name": "None", "price": 5, "size": { "cm": 20 } }');

test("shows missing fields at their place, a box empty and a group as in the template", () => {
    const rows = buildGroupRows(readGroup('{ "price": 1, "note": "" }'), DISH, new WeakMap());
    expect(listKeys(rows)).toEqual(["name?", "price", "note", "size?"]);
    expect(rows.entries[0].value).toMatchObject({ kind: "text", text: "" });
    expect(rows.entries[3].value).toMatchObject({ kind: "group", fields: [{ key: "cm", value: { text: "20" } }] });
});

test("keeps the same row for a missing field from one edit to the next, and once it is filled", () => {
    const drafts = new WeakMap<Field, Field>();
    const group = readGroup('{ "price": 1 }');
    const [name] = buildGroupRows(group, DISH, drafts).entries;
    expect(buildGroupRows({ ...group }, DISH, drafts).entries[0]).toBe(name);

    const filled = { ...group, fields: [{ key: "name", value: name.value }, ...group.fields] };
    const rows = buildGroupRows(filled, DISH, drafts);
    expect(rows.entries[0].value.id).toBe(name.value.id);
    expect(rows.missingIds.has(name.value.id)).toBe(false);
});

test("shows a new row once a filled field has another name, and leaves the others in place", () => {
    const drafts = new WeakMap<Field, Field>();
    const group = readGroup('{ "price": 1, "size": {} }');
    const [name] = buildGroupRows(group, DISH, drafts).entries;
    const renamed = { ...group, fields: [{ key: "title", value: name.value }, ...group.fields] };
    const rows = buildGroupRows(renamed, DISH, drafts);
    expect(listKeys(rows)).toEqual(["title", "name?", "price", "size"]);
    expect(new Set(rows.entries.map(({ value }) => value.id)).size).toBe(4);
});

function listKeys({ entries, missingIds }: GroupRows): string[] {
    return entries.map((entry) => {
        const key = "key" in entry ? entry.key : "";
        return missingIds.has(entry.value.id) ? `${key}?` : key;
    });
}

function readGroup(text: string): GroupValue {
    const { root } = readJson(text);
    if (root.kind !== "group") {
        throw new Error("The text must be a group.");
    }
    return root;
}
