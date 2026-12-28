import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { FieldType } from "./field-types";
import { buildTypeItems } from "./type-items";

test("offers every other type, and marks the ones that lose data", () => {
    const items = buildTypeItems(readJson('"red"').root, () => {});
    expect(items.map(({ label, warning }) => [label, warning])).toEqual([
        ["Number", "Loses data"],
        ["Boolean", "Loses data"],
        ["Group", "Loses data"],
        ["List", undefined],
        ["Null", "Loses data"],
    ]);
});

test("passes on the picked type, also when it loses data", () => {
    const pickedTypes: FieldType[] = [];
    const items = buildTypeItems(readJson('"red"').root, (type) => pickedTypes.push(type));
    items.find(({ label }) => label === "Number")?.onSelect();
    expect(pickedTypes).toEqual(["number"]);
});
