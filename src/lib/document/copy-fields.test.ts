import { expect, test } from "vitest";
import {
    fillCopyFields,
    findCopyFields,
    findFillableFields,
    findTemplateField,
    isSameField,
    setCopyField,
} from "./copy-fields";
import type { TemplateField } from "./copy-fields";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readJson, writeJson } from "./json";
import { linkCopy, makeTemplate } from "./template-edits";
import { buildId } from "./value";
import type { GroupValue, JsonValue } from "./value";

const NOTE: TemplateField = { templateKey: "Dish", keys: ["note"] };
const WIDTH: TemplateField = { templateKey: "Dish", keys: ["size", "cm"] };

test("finds the field of the template that stands for a value, also inside a group", () => {
    const menu = readMenu();
    const [pie] = findDishes(menu);
    const size = findField(pie, "size");
    expect(findTemplateField(menu, findField(pie, "note").id)).toEqual(NOTE);
    expect(findTemplateField(menu, size.kind === "group" ? findField(size, "cm").id : 0)).toEqual(WIDTH);
    expect(findTemplateField(menu, pie.id)).toBeUndefined();
    expect(findTemplateField(menu, menu.root.id)).toBeUndefined();
    expect(isSameField(NOTE, WIDTH)).toBe(false);
    expect(isSameField(NOTE, { ...NOTE, keys: ["note"] })).toBe(true);
});

test("lists the texts, numbers, and booleans of a template, those inside its groups included", () => {
    const menu = readMenu();
    const { templates } = menu.schema;
    expect(findFillableFields(templates[0], templates).map(({ keys }) => keys)).toEqual([
        ["name"],
        ["note"],
        ["size", "cm"],
    ]);
    const shape = { fields: new Map([["size", { templateKey: "Size" }]]) };
    const size = { key: "Size", name: "Size", value: readGroup('{ "cm": 0 }'), shape: {} };
    expect(findFillableFields({ ...templates[0], shape }, [size]).map(({ keys }) => keys)).toEqual([
        ["name"],
        ["note"],
    ]);
});

test("finds a field in every copy, those in lists and those on their own", () => {
    const menu = readMenu();
    const special = menu.root.kind === "group" ? findField(menu.root, "special") : menu.root;
    const linked = linkCopy(menu, special.id, menu.schema.templates[0]);
    const values = findCopyFields(linked, NOTE).map(({ value }) => (value?.kind === "text" ? value.text : value));
    expect(values.toSorted()).toEqual(["hot", undefined, undefined, undefined]);
    expect(findCopyFields(linked, NOTE)).toHaveLength(4);
});

test("leaves out a copy that has no room for the field", () => {
    const menu = readMenu('{ "name": "Tea", "size": "small" }');
    expect(findCopyFields(menu, WIDTH).map(({ copyId }) => copyId)).toEqual([findDishes(menu)[0].id]);
    expect(findCopyFields(menu, NOTE)).toHaveLength(2);
    expect(setCopyField(menu, findDishes(menu)[1].id, WIDTH, buildText("1"))).toBe(menu);
});

test("adds a missing field at its place in the template, with the group around it", () => {
    const menu = readMenu();
    const [pie, tea] = findDishes(menu);
    const edited = setCopyField(menu, tea.id, WIDTH, { kind: "number", id: buildId(), text: "7" });
    expect(writeDish(edited, 1)).toBe('{ "name": "Tea", "price": 2, "size": {"cm": 7} }');
    const named = setCopyField(edited, tea.id, NOTE, buildText("cold"));
    expect(writeDish(named, 1)).toBe('{ "name": "Tea", "price": 2, "note": "cold", "size": {"cm": 7} }');
    const replaced = setCopyField(menu, pie.id, NOTE, buildText("warm"));
    expect(findField(findDishes(replaced)[0], "note")).toEqual({
        kind: "text",
        id: findField(pie, "note").id,
        text: "warm",
    });
});

test("fills every copy that lacks the field, and changes no other value", () => {
    const menu = readMenu();
    const filled = fillCopyFields(menu, NOTE, buildText("nuts"));
    expect(findDishes(filled)[0]).toBe(findDishes(menu)[0]);
    const notes = findCopyFields(filled, NOTE).map(({ value }) => value);
    expect(notes.map((value) => (value?.kind === "text" ? value.text : value))).toEqual(["hot", "nuts", "nuts"]);
    expect(new Set(notes.map((value) => value?.id)).size).toBe(3);
    expect(fillCopyFields(filled, NOTE, buildText("x"))).toBe(filled);
    expect(filled.schema).toBe(menu.schema);
});

test("fills a copy that lies inside another copy", () => {
    const text = '{ "name": "Pie", "note": "hot", "side": { "name": "Peas" } }';
    const list = buildDocument(readJson(`[${text}, { "name": "Tea", "side": { "name": "Milk" } }]`));
    const [pie] = findDishes(list);
    const menu = makeTemplate(list, pie.id, "Dish");
    const linked = linkCopy(menu, findField(pie, "side").id, menu.schema.templates[0]);
    const filled = fillCopyFields(linked, NOTE, buildText("x"));
    expect(writeDish(filled, 1)).toBe('{ "name": "Tea", "note": "x", "side": { "name": "Milk", "note": "x" } }');
});

// a list whose first item made the template, and a group outside it
function readMenu(tea = '{ "name": "Tea", "price": 2 }'): JastriDocument {
    const pie = '{ "name": "Pie", "note": "hot", "size": { "cm": 1 }, "tags": [] }';
    const soup = tea.includes("small") ? "" : ', { "name": "Soup" }';
    const menu = buildDocument(readJson(`{ "dishes": [${pie}, ${tea}${soup}], "special": { "name": "Cake" } }`));
    return makeTemplate(menu, findDishes(menu)[0].id, "Dish");
}

// those in the list
function findDishes({ root }: JastriDocument): GroupValue[] {
    const list = root.kind === "group" ? findField(root, "dishes") : root;
    return list.kind === "list" ? list.items.map(({ value }) => requireGroup(value)) : [];
}

function findField(group: GroupValue, key: string): JsonValue {
    const field = group.fields.find((other) => other.key === key);
    if (field === undefined) {
        throw new Error(`The group must have ${key}.`);
    }
    return field.value;
}

function buildText(text: string): JsonValue {
    return { kind: "text", id: buildId(), text };
}

function readGroup(text: string): GroupValue {
    return requireGroup(readJson(text).root);
}

function requireGroup(value: JsonValue): GroupValue {
    if (value.kind !== "group") {
        throw new Error("The value must be a group.");
    }
    return value;
}

function writeDish(document: JastriDocument, index: number): string {
    return writeJson({ ...document, before: "", root: findDishes(document)[index], after: "" });
}
