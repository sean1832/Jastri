import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Template } from "../document/template";
import type { JsonValue } from "../document/value";
import { findCopyNames } from "./copy-names";

const DISH: Template = {
    key: "Dish",
    name: "Dish",
    value: { kind: "object", id: 0, fields: [] },
    shape: { fields: new Map([["code", { textType: "identifier", identifierFormat: "nanoId" }]]) },
};

test("names a copy by its title, number, or key, and tells where it is", () => {
    const { root } = readJson(
        '{ "menu": { "dishes": [{ "name": "Pie" }, { "price": 1 }] }, "days": [{ "special": { "name": "Tea" } }] }',
    );
    const [pie, second, special] = findObjects(root).filter((value) => {
        return value.kind === "object" && value.fields.some(({ key }) => key === "name" || key === "price");
    });
    const names = findCopyNames(root, new Set([pie.id, second.id, special.id]), DISH);
    expect([...names.values()]).toEqual([
        { label: "Pie", location: "menu > dishes" },
        { label: "Dish 2", location: "menu > dishes" },
        { label: "special", location: "days > Item 1" },
    ]);
});

test("gives no location at the top of the file", () => {
    const { root } = readJson('[{ "name": "Pie" }]');
    const [, pie] = [root, ...findObjects(root)];
    expect(findCopyNames(root, new Set([pie.id]), DISH).get(pie.id)).toEqual({ label: "Pie", location: "" });
});

test("does not name a copy by its ID", () => {
    const { root } = readJson('[{ "code": "V1StGXR8_Z5jdHi6B-myT", "name": "Pie" }]');
    const [pie] = findObjects(root).filter(({ kind }) => kind === "object");
    expect(findCopyNames(root, new Set([pie.id]), DISH).get(pie.id)?.label).toBe("Pie");
});

// in file order
function findObjects(value: JsonValue): JsonValue[] {
    const inner = value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
    const found = inner.flatMap((entry) => findObjects(entry.value));
    return value.kind === "object" ? [value, ...found] : found;
}
