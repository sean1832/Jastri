import { expect, test } from "vitest";
import type { MenuGroups, MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import { readJson } from "../document/json";
import { EMPTY_SHAPE } from "../document/shape";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { FieldType } from "./field-types";
import { buildAddItems, buildLockedAddItems, buildTypeItems } from "./type-items";
import type { NeighborItem } from "./type-items";

const MULTILINE: Shape = { textType: "multiline" };
const DISH: Template = { key: "Dish", name: "Dish", value: { kind: "object", id: 0, fields: [] }, shape: {} };
const NAMES: Template = { key: "Names", name: "Names", value: { kind: "list", id: 0, items: [] }, shape: {} };
const TEMPLATES = [DISH, NAMES];
const DISHES: Shape = { itemTemplateKey: "Dish" };

test("offers every other type, and marks the ones that lose data", () => {
    const entries = buildTypeItems(readJson("39").root, EMPTY_SHAPE, [], false, false, () => {});
    expect(entries.map(({ label, warning }) => [label, warning])).toEqual([
        ["Text", undefined],
        ["Boolean", "Loses data"],
        ["Object", "Loses data"],
        ["List", undefined],
        ["Null", "Loses data"],
    ]);
});

test("passes on the picked type, also when it loses data", () => {
    const pickedTypes: FieldType[] = [];
    const entries = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, [], false, false, (type) =>
        pickedTypes.push(type),
    );
    findEntry(entries, "Number").onSelect?.();
    findTextTypes(entries)[0].onSelect?.();
    expect(pickedTypes).toEqual(["number", "multiline"]);
});

test("lists the text types under Text, which is an action of its own unless it is the current type", () => {
    const fromNumber = buildTypeItems(readJson("39").root, EMPTY_SHAPE, [], false, false, () => {});
    expect(findTextTypes(fromNumber).map(({ label }) => label)).toContain("Multiline");
    expect(findEntry(fromNumber, "Text").onSelect).toBeDefined();

    const fromText = buildTypeItems(readJson('"red"').root, EMPTY_SHAPE, [], false, false, () => {});
    expect(findTextTypes(fromText).map(({ label, warning }) => [label, warning])).toContainEqual([
        "Multiline",
        undefined,
    ]);
    expect(findEntry(fromText, "Text").onSelect).toBeUndefined();
});

test("offers plain Text for a text type, without a warning", () => {
    const entries = buildTypeItems(readJson('"red"').root, MULTILINE, [], false, false, () => {});
    expect(findEntry(entries, "Text").onSelect).toBeDefined();
    expect(findEntry(entries, "Text").warning).toBeUndefined();
    expect(entries.filter((entry) => "groups" in entry).flatMap(findLabels)).not.toContain("Multiline");
});

test("says which types reach every item of a list, unless the user is asked", () => {
    const { root } = readJson('["red"]');
    const item = root.kind === "list" ? root.items[0].value : root;
    const toMultiline = findTextTypes(buildTypeItems(item, EMPTY_SHAPE, [], true, false, () => {}))[0];
    expect(toMultiline).toMatchObject({ label: "Multiline", hint: "Applies to every item" });
    const toText = findEntry(
        buildTypeItems(item, MULTILINE, [], true, false, () => {}),
        "Text",
    );
    expect(toText.hint).toBe("Applies to every item");
    expect(
        findEntry(
            buildTypeItems(item, MULTILINE, [], true, false, () => {}),
            "Number",
        ).hint,
    ).toBeUndefined();
    const asking = buildTypeItems(item, EMPTY_SHAPE, [], true, true, () => {});
    expect(findTextTypes(asking)[0].hint).toBeUndefined();
});

test("puts the item type of a list first, and says which other types make it mixed", () => {
    const groups = buildListAddItems('["red"]', { items: MULTILINE });
    expect(groups[0]).toMatchObject([{ label: "Multiline" }]);
    const [otherTypes] = groups[1];
    const others = "groups" in otherTypes ? otherTypes.groups.flat() : [];
    expect(others.map(({ label, hint }) => [label, hint])).toEqual([
        ["Text", "Makes a mixed list"],
        ["Number", "Makes a mixed list"],
        ["Boolean", "Makes a mixed list"],
        ["Object", "Makes a mixed list"],
        ["List", "Makes a mixed list"],
        ["Null", undefined],
    ]);
    expect(findTextTypes(others).map(({ label }) => label)).not.toContain("Multiline");
});

test("promises nothing on the type that a list has already", () => {
    const [, [otherTypes]] = buildListAddItems('["red"]', {});
    const others = "groups" in otherTypes ? otherTypes.groups.flat() : [];
    expect(findEntry(others, "Text")).toMatchObject({ label: "Text" });
    expect(findEntry(others, "Text").hint).toBeUndefined();
    expect(findTextTypes(others)[0].hint).toBe("Makes a mixed list");
});

test("offers every type in an empty list, and only its own type first once it has one", () => {
    expect(buildListAddItems("[]", {})).toHaveLength(1);
    expect(buildListAddItems("[]", { itemKind: "number" })[0]).toMatchObject([{ label: "Number" }]);
});

test("lists the item types under List, and makes a mixed list on a click", () => {
    const added: unknown[] = [];
    const { root } = readJson("{}");
    const [entries] =
        root.kind === "object"
            ? buildAddItems(root, EMPTY_SHAPE, [], undefined, (...picked) => added.push(picked))
            : [];
    const list = findEntry(entries, "List");
    expect("groups" in list && findLabels(list)).toEqual(["Mixed", "Text", "Number", "Boolean", "Object", "List"]);
    list.onSelect?.();
    findItemType(entries, "Number").onSelect?.();
    findTextTypes("groups" in list ? list.groups[1] : [])
        .at(-1)
        ?.onSelect?.();
    expect(added).toEqual([
        ["list", "mixed"],
        ["list", "number"],
        ["list", "identifier"],
    ]);
});

test("offers a list every other item type, and marks the ones that lose data", () => {
    const entries = buildTypeItems(readJson('["1", "two"]').root, EMPTY_SHAPE, [], false, false, () => {});
    const list = findEntry(entries, "List");
    expect(list.onSelect).toBeUndefined();
    expect(findItemType(entries, "Mixed").warning).toBeUndefined();
    expect(findItemType(entries, "Text").onSelect).toBeUndefined();
    expect(findItemType(entries, "Number").warning).toBe("Loses data");

    const mixed = buildTypeItems(readJson('["a", 1]').root, EMPTY_SHAPE, [], false, false, () => {});
    const mixedList = findEntry(mixed, "List");
    expect("groups" in mixedList && findLabels(mixedList)).not.toContain("Mixed");
});

test("offers no item types where they would reach other lists unasked", () => {
    const fromSharedText = buildTypeItems(readJson('"a"').root, EMPTY_SHAPE, [], true, false, () => {});
    expect("groups" in findEntry(fromSharedText, "List")).toBe(false);
});

test("offers the type of the last item with its own settings first in a mixed list", () => {
    const { root } = readJson('[1, "red"]');
    const groups =
        root.kind === "list"
            ? buildAddItems(root, { itemKind: "mixed" }, [], { type: "multiline", position: "last" }, () => {})
            : [];
    expect(groups[0]).toMatchObject([{ label: "Multiline", hint: "Same as last" }]);
    expect(findEntry(groups[1], "Text").hint).toBeUndefined();
});

test("marks nothing when adding to an object", () => {
    const { root } = readJson("{}");
    const [entries] = root.kind === "object" ? buildAddItems(root, EMPTY_SHAPE, [], undefined, () => {}) : [];
    expect([...entries, ...findTextTypes(entries)].filter(({ hint }) => hint !== undefined)).toEqual([]);
});

test("puts the type of the last item first in the Add menu of a mixed list", () => {
    const groups = buildListAddItems('["red", 1]', EMPTY_SHAPE, { type: "number", position: "last" });
    expect(groups.map((entries) => entries.map(({ label }) => label))).toEqual([
        ["Number"],
        ["Text", "Boolean", "Object", "List", "Null"],
    ]);
});

test("tells where the item is whose type comes first", () => {
    const findHint = (position: NeighborItem["position"]): string | undefined => {
        return buildListAddItems('["red", 1]', EMPTY_SHAPE, { type: "text", position })[0][0].hint;
    };
    expect(findHint("above")).toBe("Same as above");
    expect(findHint("below")).toBe("Same as below");
});

test("puts the template that a list follows first in its Add menu, and other templates under Other type", () => {
    const added: (FieldType | Template)[] = [];
    const { root } = readJson("[{}]");
    const groups =
        root.kind === "list" ? buildAddItems(root, DISHES, TEMPLATES, undefined, (type) => added.push(type)) : [];
    expect(groups[0].map(({ label }) => label)).toEqual(["Dish"]);
    groups[0][0].onSelect?.();
    expect(added).toEqual([DISH]);
    const [otherTypes] = groups[1];
    const others = "groups" in otherTypes ? otherTypes.groups.flat() : [];
    expect(others.map(({ label }) => label)).toEqual(["Text", "Number", "Boolean", "List", "Null", "Templates"]);
    expect(findTemplates(others)).toMatchObject([{ label: "Names", hint: "Makes a mixed list" }]);
});

test.each([
    ["{}", 1],
    ["[]", 1],
    ['["red", 1]', 2],
    ['["red"]', 1],
])("offers the templates under one entry in the Add menu of %s", (text, index) => {
    const { root } = readJson(text);
    const isContainer = root.kind === "object" || root.kind === "list";
    const neighbor: NeighborItem | undefined = root.kind === "list" ? { type: "number", position: "last" } : undefined;
    const isEmpty = root.kind === "list" && root.items.length === 0;
    const groups = isContainer
        ? buildAddItems(root, EMPTY_SHAPE, TEMPLATES, isEmpty ? undefined : neighbor, () => {})
        : [];
    const [entry] = groups[index];
    const shown = entry.label === "Other type" && "groups" in entry ? entry.groups[1] : groups[index];
    expect(shown).toHaveLength(1);
    expect(findTemplates(shown).map(({ label }) => label)).toEqual(["Dish", "Names"]);
});

test("puts the template of the last item first in a mixed list", () => {
    const { root } = readJson("[1, {}]");
    const groups =
        root.kind === "list"
            ? buildAddItems(
                  root,
                  EMPTY_SHAPE,
                  TEMPLATES,
                  { type: "object", template: DISH, position: "last" },
                  () => {},
              )
            : [];
    expect(groups[0]).toMatchObject([{ label: "Dish", hint: "Same as last" }]);
    expect(groups[1].map(({ label }) => label)).toContain("Object");
    expect(findTemplates(groups[2]).map(({ label }) => label)).toEqual(["Names"]);
});

test("offers the templates as item types, but not the one that a list follows", () => {
    const fromTexts = buildTypeItems(readJson('["red"]').root, EMPTY_SHAPE, TEMPLATES, false, false, () => {});
    expect(findTemplates([findItemType(fromTexts, "Templates")]).map(({ label, warning }) => [label, warning])).toEqual(
        [
            ["Dish", "Loses data"],
            ["Names", undefined],
        ],
    );

    const following = findEntry(
        buildTypeItems(readJson("[{}]").root, DISHES, TEMPLATES, false, false, () => {}),
        "List",
    );
    const itemTypes = "groups" in following ? following.groups.flat() : [];
    expect(findEntry(itemTypes, "Object")).toBeDefined();
    expect(findTemplates(itemTypes).map(({ label }) => label)).toEqual(["Names"]);
});

function buildListAddItems(text: string, shape: Shape, neighbor?: NeighborItem): MenuGroups {
    const { root } = readJson(text);
    return root.kind === "list" ? buildAddItems(root, shape, [], neighbor, () => {}) : [];
}

function findItemType(entries: readonly (MenuItem | Submenu)[], label: string): MenuItem | Submenu {
    const list = findEntry(entries, "List");
    return findEntry("groups" in list ? list.groups.flat() : [], label);
}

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

function findTemplates(entries: readonly (MenuItem | Submenu)[]): readonly (MenuItem | Submenu)[] {
    const templates = findEntry(entries, "Templates");
    return "groups" in templates ? templates.groups.flat() : [];
}

function findLabels(submenu: Submenu): readonly string[] {
    return submenu.groups.flat().map(({ label }) => label);
}

test("offers only the item type of a list while the structure is locked", () => {
    const readLabels = (json: string, shape: Shape): string[] => {
        const { root } = readJson(json);
        if (root.kind !== "object" && root.kind !== "list") {
            throw new Error("The JSON must be an object or list.");
        }
        return buildLockedAddItems(root, shape, TEMPLATES, () => {}).flatMap((group) =>
            group.map(({ label }) => label),
        );
    };
    expect(readLabels('["red"]', { items: MULTILINE })).toEqual(["Multiline"]);
    expect(readLabels("[]", DISHES)).toEqual(["Dish"]);
    expect(readLabels('[{ "a": 1 }]', EMPTY_SHAPE)).toEqual([]);
    expect(readLabels('["red", 1]', EMPTY_SHAPE)).toEqual([]);
    expect(readLabels("{}", EMPTY_SHAPE)).toEqual([]);
});
