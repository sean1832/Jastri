import { expect, test } from "vitest";
import {
    clearCopyField,
    fillCopyFields,
    findCopyFields,
    findFillableFields,
    findRenamableCopies,
    findReplaceableCopies,
    findTemplateField,
    isSameField,
    moveCopyFields,
    removeCopyFields,
    renameCopyFields,
    replaceCopyFields,
    setCopyField,
} from "./copy-fields";
import type { TemplateField } from "./copy-fields";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readJson, writeJson } from "./json";
import { buildTemplatePage } from "./template-page";
import { linkCopy, makeTemplate } from "./template-edits";
import { buildId } from "./value";
import type { JsonValue, ObjectValue } from "./value";

const NOTE: TemplateField = { templateKey: "Dish", keys: ["note"] };
const WIDTH: TemplateField = { templateKey: "Dish", keys: ["size", "cm"] };

test("finds the field of the template that stands for a value, also inside an object", () => {
    const menu = readMenu();
    const [pie] = findDishes(menu);
    const size = findField(pie, "size");
    expect(findTemplateField(menu, findField(pie, "note").id)).toEqual(NOTE);
    expect(findTemplateField(menu, size.kind === "object" ? findField(size, "cm").id : 0)).toEqual(WIDTH);
    expect(findTemplateField(menu, pie.id)).toBeUndefined();
    expect(findTemplateField(menu, menu.root.id)).toBeUndefined();
    expect(isSameField(NOTE, WIDTH)).toBe(false);
    expect(isSameField(NOTE, { ...NOTE, keys: ["note"] })).toBe(true);
});

test("lists the texts, numbers, and booleans of a template, those inside its objects included", () => {
    const menu = readMenu();
    const { templates } = menu.schema;
    expect(findFillableFields(templates[0], templates).map(({ keys }) => keys)).toEqual([
        ["name"],
        ["note"],
        ["size", "cm"],
    ]);
    const shape = { fields: new Map([["size", { templateKey: "Size" }]]) };
    const size = { key: "Size", name: "Size", value: readObject('{ "cm": 0 }'), shape: {} };
    expect(findFillableFields({ ...templates[0], shape }, [size]).map(({ keys }) => keys)).toEqual([
        ["name"],
        ["note"],
    ]);
});

test("finds a field in every copy, those in lists and those on their own", () => {
    const menu = readMenu();
    const special = menu.root.kind === "object" ? findField(menu.root, "special") : menu.root;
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

test("adds a missing field at its place in the template, with the object around it", () => {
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

test("clears a field out of one copy, inside an object too, and puts it back", () => {
    const menu = readMenu();
    const [pie, tea] = findDishes(menu);
    const clearing = clearCopyField(menu, pie.id, WIDTH);
    if (clearing === null) {
        throw new Error("The width must be cleared.");
    }
    const { document, clearedField } = clearing;
    expect(writeDish(document, 0)).toBe('{ "name": "Pie", "note": "hot", "size": {}, "tags": [] }');
    expect(document.schema).toBe(menu.schema);
    const filled = setCopyField(document, pie.id, WIDTH, { kind: "number", id: buildId(), text: "7" }, clearedField);
    expect(writeDish(filled, 0)).toContain('"cm": 7');
    expect(clearCopyField(menu, tea.id, WIDTH)).toBeNull();
});

test("fills every copy that lacks the field, and changes no other value", () => {
    const menu = readMenu();
    const filled = fillCopyFields(menu, NOTE, () => buildText("nuts"));
    expect(findDishes(filled)[0]).toBe(findDishes(menu)[0]);
    const notes = findCopyFields(filled, NOTE).map(({ value }) => value);
    expect(notes.map((value) => (value?.kind === "text" ? value.text : value))).toEqual(["hot", "nuts", "nuts"]);
    expect(new Set(notes.map((value) => value?.id)).size).toBe(3);
    expect(fillCopyFields(filled, NOTE, () => buildText("x"))).toBe(filled);
    expect(filled.schema).toBe(menu.schema);
});

test("fills a copy that lies inside another copy", () => {
    const text = '{ "name": "Pie", "note": "hot", "side": { "name": "Peas" } }';
    const list = buildDocument(readJson(`[${text}, { "name": "Tea", "side": { "name": "Milk" } }]`));
    const [pie] = findDishes(list);
    const menu = makeTemplate(list, pie.id, "Dish");
    const linked = linkCopy(menu, findField(pie, "side").id, menu.schema.templates[0]);
    const filled = fillCopyFields(linked, NOTE, () => buildText("x"));
    expect(writeDish(filled, 1)).toBe('{ "name": "Tea", "note": "x", "side": { "name": "Milk", "note": "x" } }');
});

test("sets the field in every copy, also in those that have another value", () => {
    const menu = readMenu();
    const edited = replaceCopyFields(menu, NOTE, () => buildText("nuts"));
    const notes = findCopyFields(edited, NOTE).map(({ value }) => value);
    expect(notes.map((value) => (value?.kind === "text" ? value.text : value))).toEqual(["nuts", "nuts", "nuts"]);
    expect(new Set(notes.map((value) => value?.id)).size).toBe(3);
    expect(notes[0]?.id).toBe(findField(findDishes(menu)[0], "note").id);
    expect(writeJson(edited)).toContain('"special": { "name": "Cake" }');
    expect(edited.schema).toBe(menu.schema);
});

test("keeps an object or a list that a copy has in the place of the field", () => {
    const menu = readMenu('{ "name": "Tea", "note": ["a", "b"] }');
    const [pie, , soup] = findDishes(menu);
    expect([...findReplaceableCopies(menu, NOTE)]).toEqual([pie.id, soup.id]);
    const edited = replaceCopyFields(menu, NOTE, () => buildText("nuts"));
    expect(writeDish(edited, 1)).toBe('{ "name": "Tea", "note": ["a", "b"] }');
    expect(writeDish(edited, 2)).toBe('{ "name": "Soup", "note": "nuts" }');
});

test("finds the field of a template on its own page", () => {
    const menu = readMenu();
    const [template] = menu.schema.templates;
    const page = buildTemplatePage(menu, template);
    const note = findField(requireObject(template.value), "note");
    expect(findTemplateField(page, note.id, "Dish")).toEqual(NOTE);
    expect(findTemplateField(page, note.id)).toBeUndefined();
    expect(findTemplateField(page, template.value.id, "Dish")).toBeUndefined();
});

test("renames a field in every copy that has it, and leaves one that has the new key alone", () => {
    const menu = readMenu('{ "name": "Tea", "title": "x" }');
    expect(findRenamableCopies(menu, { ...NOTE, keys: ["name"] }, "title").size).toBe(2);
    const edited = renameCopyFields(menu, { ...NOTE, keys: ["name"] }, "title");
    expect([0, 1, 2].map((index) => writeDish(edited, index))).toEqual([
        '{ "title": "Pie", "note": "hot", "size": { "cm": 1 }, "tags": [] }',
        '{ "name": "Tea", "title": "x" }',
        '{ "title": "Soup" }',
    ]);
    const nested = renameCopyFields(menu, WIDTH, "width");
    expect(writeDish(nested, 0)).toBe('{ "name": "Pie", "note": "hot", "size": { "width": 1 }, "tags": [] }');
    expect(nested.schema).toBe(menu.schema);
});

test("moves a field to its new object in the copies that have that object", () => {
    const menu = readMenu();
    const { templates } = menu.schema;
    const value = readObject('{ "name": "", "size": { "cm": 1, "note": "" }, "tags": [] }');
    const moved = { ...menu, schema: { ...menu.schema, templates: [{ ...templates[0], value }] } };
    const edited = moveCopyFields(moved, NOTE, { ...NOTE, keys: ["size", "note"] });
    expect(writeDish(edited, 0)).toBe('{ "name": "Pie", "size": { "cm": 1, "note": "hot" }, "tags": [] }');
    expect(writeDish(edited, 1)).toBe('{ "name": "Tea", "price": 2 }');
    expect(edited.schema).toBe(moved.schema);
    const back = moveCopyFields({ ...edited, schema: menu.schema }, { ...NOTE, keys: ["size", "note"] }, NOTE);
    expect(writeJson(back)).toBe(writeJson(menu));
    expect(moveCopyFields(back, WIDTH, { ...WIDTH, keys: ["name"] })).toBe(back);
});

test("removes a field from every copy, and nothing outside them", () => {
    const menu = readMenu();
    const edited = removeCopyFields(menu, { ...NOTE, keys: ["name"] });
    expect(writeDish(edited, 1)).toBe('{ "price": 2 }');
    expect(writeDish(edited, 2)).toBe("{}");
    expect(writeJson(edited)).toContain('"special": { "name": "Cake" }');
    expect(edited.schema).toBe(menu.schema);
    expect(removeCopyFields(edited, { ...NOTE, keys: ["name"] })).toBe(edited);
});

// a list whose first item made the template, and an object outside it
function readMenu(tea = '{ "name": "Tea", "price": 2 }'): JastriDocument {
    const pie = '{ "name": "Pie", "note": "hot", "size": { "cm": 1 }, "tags": [] }';
    const soup = tea.includes("small") ? "" : ', { "name": "Soup" }';
    const menu = buildDocument(readJson(`{ "dishes": [${pie}, ${tea}${soup}], "special": { "name": "Cake" } }`));
    return makeTemplate(menu, findDishes(menu)[0].id, "Dish");
}

// those in the list
function findDishes({ root }: JastriDocument): ObjectValue[] {
    const list = root.kind === "object" ? findField(root, "dishes") : root;
    return list.kind === "list" ? list.items.map(({ value }) => requireObject(value)) : [];
}

function findField(object: ObjectValue, key: string): JsonValue {
    const field = object.fields.find((other) => other.key === key);
    if (field === undefined) {
        throw new Error(`The object must have ${key}.`);
    }
    return field.value;
}

function buildText(text: string): JsonValue {
    return { kind: "text", id: buildId(), text };
}

function readObject(text: string): ObjectValue {
    return requireObject(readJson(text).root);
}

function requireObject(value: JsonValue): ObjectValue {
    if (value.kind !== "object") {
        throw new Error("The value must be an object.");
    }
    return value;
}

function writeDish(document: JastriDocument, index: number): string {
    return writeJson({ ...document, before: "", root: findDishes(document)[index], after: "" });
}
