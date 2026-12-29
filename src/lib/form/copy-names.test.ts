import { expect, test } from "vitest";
import { readJson } from "../document/json";
import { EMPTY_SCHEMA } from "../document/schema";
import { buildDocument } from "../document/document";
import { changeFieldSettings } from "../document/edits";
import type { JsonValue } from "../document/value";
import { findCopyNames } from "./copy-names";

test("names a copy by its title, number, or key, and tells where it is", () => {
    const { root } = readJson(
        '{ "menu": { "dishes": [{ "name": "Pie" }, { "price": 1 }] }, "days": [{ "special": { "name": "Tea" } }] }',
    );
    const [pie, second, special] = findGroups(root).filter((value) => {
        return value.kind === "group" && value.fields.some(({ key }) => key === "name" || key === "price");
    });
    const names = findCopyNames({ root, schema: EMPTY_SCHEMA }, new Set([pie.id, second.id, special.id]), "Dish");
    expect([...names.values()]).toEqual([
        { label: "Pie", location: "menu > dishes" },
        { label: "Dish 2", location: "menu > dishes" },
        { label: "special", location: "days > Item 1" },
    ]);
});

test("gives no location at the top of the file", () => {
    const { root } = readJson('[{ "name": "Pie" }]');
    const [, pie] = [root, ...findGroups(root)];
    expect(findCopyNames({ root, schema: EMPTY_SCHEMA }, new Set([pie.id]), "Dish").get(pie.id)).toEqual({
        label: "Pie",
        location: "",
    });
});

// in file order
function findGroups(value: JsonValue): JsonValue[] {
    const inner = value.kind === "group" ? value.fields : value.kind === "list" ? value.items : [];
    const found = inner.flatMap((entry) => findGroups(entry.value));
    return value.kind === "group" ? [value, ...found] : found;
}

test("uses the labels of the fields", () => {
    const document = buildDocument(readJson('{ "menu": { "special": { "price": 1 } } }'));
    const [root, menu, special] = findGroups(document.root);
    const labelled = changeFieldSettings(document, menu.id, { label: "Lunch menu" });
    const both = changeFieldSettings(labelled, special.id, { label: "Special" });
    const names = findCopyNames(both, new Set([special.id]));
    expect(root.id).toBe(document.root.id);
    expect(names.get(special.id)).toEqual({ label: "Special", location: "Lunch menu" });
});
