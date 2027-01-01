import { expect, test } from "vitest";
import type { MenuGroups, MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import { readJson } from "../document/json";
import { EMPTY_SHAPE } from "../document/shape";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { FieldType } from "./field-types";
import { getItemType } from "./item-type";
import { buildAddItems, buildItemTypeItems, buildMisfitItems, buildTypeItems } from "./type-items";
import type { ItemTypeChoice, NeighborItem } from "./type-items";

const MULTILINE: Shape = { textType: "multiline" };
const DISH: Template = { key: "Dish", name: "Dish", value: { kind: "object", id: 0, fields: [] }, shape: {} };
const NAMES: Template = { key: "Names", name: "Names", value: { kind: "list", id: 0, items: [] }, shape: {} };
const TEMPLATES = [DISH, NAMES];
const ignore = (): void => {};

// ============ type of a value ============

test("offers every other type, and marks the ones that lose data", () => {
    const entries = buildTypeItems(readJson("39").root, EMPTY_SHAPE, false, ignore);
    expect(entries.map(({ label, warning }) => [label, warning])).toEqual([
        ["Text", undefined],
        ["Boolean", "Loses data"],
        ["Object", "Loses data"],
        ["List", undefined],
        ["Null", "Loses data"],
    ]);
});

test("offers one plain List, and none for a list", () => {
    const fromText = buildTypeItems(readJson('"a"').root, EMPTY_SHAPE, false, ignore);
    expect("groups" in findEntry(fromText, "List")).toBe(false);
    const fromList = buildTypeItems(readJson("[1]").root, EMPTY_SHAPE, false, ignore);
    expect(findLabels([fromList])).not.toContain("List");
});

test("passes on the picked type, also when it loses data", () => {
    const pickedTypes: FieldType[] = [];
    const entries = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, false, (type) => pickedTypes.push(type));
    findEntry(entries, "Number").onSelect?.();
    findInside(entries, "Text")[0].onSelect?.();
    expect(pickedTypes).toEqual(["number", "multiline"]);
});

test("lists the text types under Text, which is an action of its own unless it is the current type", () => {
    const fromNumber = buildTypeItems(readJson("39").root, EMPTY_SHAPE, false, ignore);
    expect(findInside(fromNumber, "Text").map(({ label }) => label)).toContain("Multiline");
    expect(findEntry(fromNumber, "Text").onSelect).toBeDefined();

    const fromText = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, false, ignore);
    expect(findEntry(findInside(fromText, "Text"), "Multiline").warning).toBeUndefined();
    expect(findEntry(fromText, "Text").onSelect).toBeUndefined();
});

test("offers plain Text for a text type, without a warning", () => {
    const entries = buildTypeItems(readJson('"red"').root, MULTILINE, false, ignore);
    expect(findEntry(entries, "Text").onSelect).toBeDefined();
    expect(findEntry(entries, "Text").warning).toBeUndefined();
    expect(findLabels([findInside(entries, "Text")])).not.toContain("Multiline");
});

test("says which types reach the values that share the settings", () => {
    const { root } = readJson('"red"');
    const shared = buildTypeItems(root, MULTILINE, true, ignore);
    expect(findEntry(shared, "Text").hint).toBe("Applies to every item");
    expect(findEntry(shared, "Number").hint).toBeUndefined();
    expect(findEntry(buildTypeItems(root, MULTILINE, false, ignore), "Text").hint).toBeUndefined();
});

// ============ item type of a list ============

test("offers a list every item type, with Mixed last, and marks the current one", () => {
    const groups = buildListTypes('["red"]');
    expect(groups.map((group) => findLabels([group]))).toEqual([
        ["Text", "Number", "Boolean", "Object", "List"],
        ["Templates"],
        ["Mixed"],
    ]);
    expect(findChecked(groups)).toEqual(["Text"]);
    expect(findChecked(buildListTypes('["red", 1]'))).toEqual(["Mixed"]);
    expect(findChecked(buildListTypes("[]"))).toEqual([]);
});

test("says how many items each type would blank", () => {
    const entries = buildListTypes('["1", "two", null]').flat();
    expect(findEntry(entries, "Number").warning).toBe("Loses 1 of 3");
    expect(findEntry(entries, "Object").warning).toBe("Loses 2 of 3");
    expect(findEntry(entries, "Text").warning).toBeUndefined();
    expect(findEntry(entries, "Mixed").warning).toBeUndefined();
    expect(findInside(entries, "Templates").map(({ label, warning }) => [label, warning])).toEqual([
        ["Dish", "Loses 2 of 3"],
        ["Names", undefined],
    ]);
});

test("names the current type on the entry that hides it", () => {
    const multiline = buildListTypes('["red"]', { items: MULTILINE }).flat();
    expect(findEntry(multiline, "Text")).toMatchObject({ hint: "Multiline", isChecked: false });
    expect(findEntry(findInside(multiline, "Text"), "Multiline")).toMatchObject({ isChecked: true });

    const dishes = buildListTypes("[{}]", { itemTemplateKey: "Dish" }).flat();
    expect(findEntry(dishes, "Templates").hint).toBe("Dish");
    expect(findEntry(findInside(dishes, "Templates"), "Dish")).toMatchObject({ isChecked: true });
    expect(findEntry(dishes, "Text").hint).toBeUndefined();
});

test("says so when the item type belongs to other lists too", () => {
    const entries = buildListTypes("[1]", EMPTY_SHAPE, true).flat();
    expect(findEntry(entries, "Boolean").hint).toBe("Applies to every item");
    expect(findEntry(buildListTypes("[1]").flat(), "Boolean").hint).toBeUndefined();
});

test("offers an item of another type the one of its list, or to make the list mixed", () => {
    const read = (text: string): unknown => {
        const entries = buildMisfitItems(readJson(text).root, "number", ignore, ignore);
        return entries.map(({ label, warning }) => [label, warning]);
    };
    expect(read('"two"')).toEqual([
        ["Change to Number", "Loses data"],
        ["Make the list mixed", undefined],
    ]);
    expect(read('"2"')).toEqual([
        ["Change to Number", undefined],
        ["Make the list mixed", undefined],
    ]);
    expect(read("null")).toEqual([["Change to Number", undefined]]);
});

// ============ new values ============

test("offers an object every type and the templates, without notes", () => {
    const groups = buildAdd("{}");
    expect(groups.map((group) => findLabels([group]))).toEqual([
        ["Text", "Number", "Boolean", "Object", "List", "Null"],
        ["Templates"],
    ]);
    expect(groups.flat().filter(({ hint }) => hint !== undefined)).toEqual([]);
});

test.each(["[]", "[null]"])("asks for the item type with the first item of %s", (text) => {
    const added: unknown[] = [];
    const groups = buildAdd(text, EMPTY_SHAPE, undefined, (...picked) => added.push(picked));
    expect(groups.map((group) => findLabels([group]))).toEqual([
        ["Text", "Number", "Boolean", "Object", "List"],
        ["Templates"],
        ["Mixed"],
    ]);
    const entries = groups.flat();
    findEntry(entries, "Number").onSelect?.();
    findInside(entries, "Templates")[0].onSelect?.();
    findEntry(findInside(entries, "Mixed"), "Number").onSelect?.();
    findEntry(findInside(entries, "Mixed"), "Null").onSelect?.();
    expect(added).toEqual([
        ["number", "number"],
        [DISH, DISH],
        ["number", "mixed"],
        ["null", "mixed"],
    ]);
});

test("offers the type of the last item with its own settings first in a mixed list", () => {
    const groups = buildAdd('[1, "red"]', EMPTY_SHAPE, { type: "multiline", position: "last" });
    expect(groups[0]).toMatchObject([{ label: "Multiline", hint: "Same as last" }]);
    expect(findEntry(groups[1], "Text").hint).toBeUndefined();
});

test("puts the type of the last item first in the Add menu of a mixed list", () => {
    const groups = buildAdd('["red", 1]', EMPTY_SHAPE, { type: "number", position: "last" });
    expect(groups.map((group) => findLabels([group]))).toEqual([
        ["Number"],
        ["Text", "Boolean", "Object", "List", "Null"],
        ["Templates"],
    ]);
});

test("tells where the item is whose type comes first", () => {
    const findHint = (position: NeighborItem["position"]): string | undefined => {
        return buildAdd('["red", 1]', EMPTY_SHAPE, { type: "text", position })[0][0].hint;
    };
    expect(findHint("above")).toBe("Same as above");
    expect(findHint("below")).toBe("Same as below");
});

test("puts the template of the last item first in a mixed list", () => {
    const groups = buildAdd("[1, {}]", EMPTY_SHAPE, { type: "object", template: DISH, position: "last" });
    expect(groups[0]).toMatchObject([{ label: "Dish", hint: "Same as last" }]);
    expect(findLabels([groups[1]])).toContain("Object");
    expect(findLabels([findInside(groups[2], "Templates")])).toEqual(["Names"]);
});

// ============ menus ============

function buildListTypes(text: string, shape: Shape = EMPTY_SHAPE, isShared = false): MenuGroups {
    const { root } = readJson(text);
    if (root.kind !== "list") {
        throw new Error("The JSON must be a list.");
    }
    const choice: ItemTypeChoice = {
        currentType: getItemType(root, shape, TEMPLATES),
        items: root.items.map(({ value }) => value),
        templates: TEMPLATES,
        isShared,
    };
    return buildItemTypeItems(choice, ignore);
}

function buildAdd(
    text: string,
    shape: Shape = EMPTY_SHAPE,
    neighbor?: NeighborItem,
    onAdd: Parameters<typeof buildAddItems>[4] = ignore,
): MenuGroups {
    const { root } = readJson(text);
    if (root.kind !== "object" && root.kind !== "list") {
        throw new Error("The JSON must be an object or list.");
    }
    return buildAddItems(root, shape, TEMPLATES, neighbor, onAdd);
}

function findEntry(entries: readonly (MenuItem | Submenu)[], label: string): MenuItem | Submenu {
    const entry = entries.find((candidate) => candidate.label === label);
    if (entry === undefined) {
        throw new Error(`The menu must have the entry ${label}.`);
    }
    return entry;
}

/** Entries of the submenu with a label. */
function findInside(entries: readonly (MenuItem | Submenu)[], label: string): readonly (MenuItem | Submenu)[] {
    const entry = findEntry(entries, label);
    return "groups" in entry ? entry.groups.flat() : [];
}

function findLabels(groups: readonly (readonly (MenuItem | Submenu)[])[]): readonly string[] {
    return groups.flat().map(({ label }) => label);
}

function findChecked(groups: MenuGroups): readonly string[] {
    const checked = groups.flat().filter((entry) => "isChecked" in entry && entry.isChecked === true);
    return checked.map(({ label }) => label);
}
