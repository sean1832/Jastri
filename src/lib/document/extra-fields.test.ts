import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings, findValue } from "./edits";
import { addFieldToTemplate, findExtraFields, updateTemplate } from "./extra-fields";
import { readJson, writeJson } from "./json";
import { makeTemplate } from "./template-edits";
import type { Template } from "./template";
import { copyValue } from "./value";
import type { JsonValue, ObjectValue } from "./value";

test("finds extra fields at any depth, and an extra object as a whole", () => {
    const template = buildTemplate("Dish", '{ "name": "", "size": { "cm": 0 } }');
    const item = readObject('{ "id": 1, "name": 2, "size": { "cm": 1, "unit": "m" }, "seo": { "title": "" } }');
    const places = findExtraFields(item, template, [template]).map(({ place }) => place);
    expect(places).toEqual([["id"], ["size", "unit"], ["seo"]]);
    expect(findExtraFields(readObject('{ "name": "" }'), template, [template])).toEqual([]);
});

test("leaves out the extra fields of an object that follows a template of its own", () => {
    const size = buildTemplate("Size", '{ "cm": 0 }');
    const shape = { fields: new Map([["size", { templateKey: "Size" }]]) };
    const template = { ...buildTemplate("Dish", '{ "size": { "cm": 0 } }'), shape };
    const item = readObject('{ "size": { "unit": "m" }, "id": 1 }');
    expect(findExtraFields(item, template, [size, template]).map(({ place }) => place)).toEqual([["id"]]);
});

test("adds every extra field of an item to the template, blank and beside the same fields, and leaves the data alone", () => {
    const menu = readDishes('{ "id": 7, "name": "Tea", "note": "x", "size": { "unit": "m", "cm": 1 }, "tags": ["a"] }');
    const edited = updateTemplate(menu, findDish(menu, 1).id);
    expect(edited.root).toBe(menu.root);
    expect(writeTemplate(edited)).toBe(
        '{ "id": 0, "name": "", "note": "", "price": 0, "size": { "unit": "", "cm": 0 }, "tags": [] }',
    );
    const { templates } = edited.schema;
    expect(findExtraFields(findDish(edited, 1), templates[0], templates)).toEqual([]);
    expect(updateTemplate(edited, findDish(menu, 1).id)).toBe(edited);
});

test("adds one extra field, also inside an object of the item", () => {
    const menu = readDishes('{ "note": "x", "size": { "unit": "m" }, "id": 7 }');
    const [note, size] = findDish(menu, 1).fields;
    expect(writeTemplate(addFieldToTemplate(menu, note.value.id))).toBe(
        '{ "note": "", "name": "", "price": 0, "size": { "cm": 0 } }',
    );
    const unit = size.value.kind === "object" ? size.value.fields[0].value : note.value;
    expect(writeTemplate(addFieldToTemplate(menu, unit.id))).toBe(
        '{ "name": "", "price": 0, "size": { "unit": "", "cm": 0 } }',
    );
});

test("keeps the settings of an extra field, and remembers what an extra list holds", () => {
    const menu = readDishes('{ "note": "x", "tags": ["a"] }');
    const [note] = findDish(menu, 1).fields;
    const edited = updateTemplate(changeSettings(menu, note.value.id, { textType: "color" }), findDish(menu, 1).id);
    expect(edited.schema.templates[0].shape.fields).toEqual(
        new Map<string, object>([
            ["note", { textType: "color" }],
            ["tags", { itemKind: "text" }],
        ]),
    );
});

test("leaves the document alone for a field that the template has, and for a value without a template", () => {
    const menu = readDishes('{ "name": "Tea", "tags": [{ "a": 1 }] }');
    const [name, tags] = findDish(menu, 1).fields;
    const inner = tags.value.kind === "list" ? tags.value.items[0].value : name.value;
    for (const { id } of [name.value, inner, menu.root]) {
        expect(addFieldToTemplate(menu, id)).toBe(menu);
        expect(updateTemplate(menu, id)).toBe(menu);
    }
});

// a list whose first item made the template
function readDishes(dish: string): JastriDocument {
    const first = '{ "name": "Pie", "price": 5, "size": { "cm": 1 } }';
    const list = buildDocument(readJson(`[${first}, ${dish}]`));
    return makeTemplate(list, findDish(list, 0).id, "Dish");
}

function findDish({ root }: JastriDocument, index: number): ObjectValue {
    const dish = root.kind === "list" ? findValue(root, root.items[index].value.id) : undefined;
    return requireObject(dish);
}

function buildTemplate(key: string, text: string): Template {
    return { key, name: key, value: readObject(text), shape: {} };
}

function readObject(text: string): ObjectValue {
    return requireObject(readJson(text).root);
}

function requireObject(value: JsonValue | undefined): ObjectValue {
    if (value?.kind !== "object") {
        throw new Error("The value must be an object.");
    }
    return value;
}

// as a new item
function writeTemplate({ schema }: JastriDocument): string {
    const root = copyValue(schema.templates[0].value);
    return writeJson({ before: "", root, after: "", indentation: "  ", lineEnding: "\n" });
}
