import { expect, test } from "vitest";
import type { MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import { readJson } from "../document/json";
import { EMPTY_SHAPE } from "../document/shape";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { FieldType } from "./field-types";
import { buildAddItems, buildTypeItems } from "./type-items";

const MULTILINE: Shape = { textType: "multiline" };

test("offers every other type, and marks the ones that lose data", () => {
    const entries = buildTypeItems(readJson("39").root, EMPTY_SHAPE, false, () => {});
    expect(entries.map(({ label, warning }) => [label, warning])).toEqual([
        ["Text", undefined],
        ["Boolean", "Loses data"],
        ["Group", "Loses data"],
        ["List", undefined],
        ["Null", "Loses data"],
    ]);
});

test("passes on the picked type, also when it loses data", () => {
    const pickedTypes: FieldType[] = [];
    const entries = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, false, (type) => pickedTypes.push(type));
    findEntry(entries, "Number").onSelect?.();
    findTextTypes(entries)[0].onSelect?.();
    expect(pickedTypes).toEqual(["number", "multiline"]);
});

test("lists the text types under Text, which is an action of its own unless it is the current type", () => {
    const fromNumber = buildTypeItems(readJson("39").root, EMPTY_SHAPE, false, () => {});
    expect(findTextTypes(fromNumber).map(({ label }) => label)).toContain("Multiline");
    expect(findEntry(fromNumber, "Text").onSelect).toBeDefined();

    const fromText = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, false, () => {});
    expect(findTextTypes(fromText).map(({ label, warning }) => [label, warning])).toContainEqual([
        "Multiline",
        undefined,
    ]);
    expect(findEntry(fromText, "Text").onSelect).toBeUndefined();
});

test("offers plain Text for a text type, without a warning", () => {
    const entries = buildTypeItems(readJson('"red"').root, MULTILINE, false, () => {});
    expect(findEntry(entries, "Text").onSelect).toBeDefined();
    expect(findEntry(entries, "Text").warning).toBeUndefined();
    expect(entries.filter((entry) => "groups" in entry).flatMap(findLabels)).not.toContain("Multiline");
});

test("says which types reach every item of a list", () => {
    const { root } = readJson('["red"]');
    const item = root.kind === "list" ? root.items[0].value : root;
    const toMultiline = findTextTypes(buildTypeItems(item, EMPTY_SHAPE, true, () => {}))[0];
    expect(toMultiline).toMatchObject({ label: "Multiline", hint: "Applies to every item" });
    const toText = findEntry(
        buildTypeItems(item, MULTILINE, true, () => {}),
        "Text",
    );
    expect(toText.hint).toBe("Applies to every item");
    expect(
        findEntry(
            buildTypeItems(item, MULTILINE, true, () => {}),
            "Number",
        ).hint,
    ).toBeUndefined();
});

test("offers the text type of a list again, and marks the types that would change it", () => {
    const { root } = readJson('["red"]');
    const groups = root.kind === "list" ? buildAddItems(root, MULTILINE, undefined, () => {}) : [];
    expect(groups[0]).toMatchObject([{ label: "Multiline", hint: "Same as last" }]);
    expect(findEntry(groups[1], "Text").hint).toBe("Applies to every item");
    expect(findTextTypes(groups[1]).map(({ label }) => label)).not.toContain("Multiline");
});

test("marks nothing when adding to a group", () => {
    const { root } = readJson("{}");
    const [entries] = root.kind === "group" ? buildAddItems(root, EMPTY_SHAPE, undefined, () => {}) : [];
    expect([...entries, ...findTextTypes(entries)].filter(({ hint }) => hint !== undefined)).toEqual([]);
});

test("puts the type of the last item first in the Add menu of a list", () => {
    const { root } = readJson('["red", 1]');
    const groups = root.kind === "list" ? buildAddItems(root, EMPTY_SHAPE, undefined, () => {}) : [];
    expect(groups.map((entries) => entries.map(({ label }) => label))).toEqual([
        ["Number"],
        ["Text", "Boolean", "Group", "List", "Null"],
    ]);
});

test("puts the template that a list follows first in its Add menu", () => {
    const dish: Template = { key: "Dish", name: "Dish", value: { kind: "group", id: 0, fields: [] }, shape: {} };
    const added: (FieldType | Template)[] = [];
    const { root } = readJson("[{}]");
    const groups = root.kind === "list" ? buildAddItems(root, EMPTY_SHAPE, dish, (type) => added.push(type)) : [];
    expect(groups.map((entries) => entries.map(({ label }) => label))).toEqual([
        ["Dish"],
        ["Text", "Number", "Boolean", "Group", "List", "Null"],
    ]);
    groups[0][0].onSelect?.();
    expect(added).toEqual([dish]);
});

function findEntry(entries: readonly (MenuItem | Submenu)[], label: string): MenuItem | Submenu {
    const entry = entries.find((candidate) => candidate.label === label);
    if (entry === undefined) {
        throw new Error(`The menu must have the entry ${label}.`);
    }
    return entry;
}

function findTextTypes(entries: readonly (MenuItem | Submenu)[]): readonly (MenuItem | Submenu)[] {
    const text = findEntry(entries, "Text");
    return "groups" in text ? text.groups.flat() : [];
}

function findLabels(submenu: Submenu): readonly string[] {
    return submenu.groups.flat().map(({ label }) => label);
}
