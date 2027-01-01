import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson } from "../document/json";
import type { Shape } from "../document/shape";
import { makeTemplate } from "../document/template-edits";
import type { Entry } from "../document/value";
import {
    findCopiesLabel,
    findEntryTemplate,
    findEntryTemplateObject,
    findFieldSettings,
    findInnerType,
    findLinkedTemplate,
    findUpdateLabel,
    hasTypeButton,
    isExtraField,
} from "./entry-settings";
import type { EntryHolder } from "./entry-settings";
import type { ItemType } from "./item-type";

/** Rows of a file whose only field is a list of the template "Dish", which has a name. */
function buildHolders(json: string): { file: EntryHolder; list: EntryHolder; dishes: Entry } {
    const document = buildDocument(readJson(json));
    const { root } = document;
    if (root.kind !== "object" || root.fields[0].value.kind !== "list") {
        throw new Error("The file must hold a list.");
    }
    const [dishes] = root.fields;
    const { value: list } = dishes;
    if (list.kind !== "list") {
        throw new Error("The field must be a list.");
    }
    const { schema } = makeTemplate(document, list.items[0].value.id, "Dish");
    const { templates, itemShapes, rootShape } = schema;
    const listShape = rootShape.fields?.get("dishes") ?? {};
    return {
        file: { container: root, shape: rootShape, templates, itemShapes },
        list: {
            container: list,
            shape: listShape,
            listType: "object",
            itemTemplate: templates[0],
            templates,
            itemShapes,
        },
        dishes,
    };
}

test("tells the template of an item, and the one that a list opens", () => {
    const { file, list, dishes } = buildHolders('{ "dishes": [{ "name": "Pie" }] }');
    const [pie] = list.container.kind === "list" ? list.container.items : [];

    expect(findEntryTemplate(list, pie)?.name).toBe("Dish");
    expect(findEntryTemplate(file, dishes)).toBeUndefined();
    expect(findLinkedTemplate(file, dishes)?.name).toBe("Dish");
    expect(findInnerType(file, dishes)).toMatchObject({ name: "Dish" });
});

test.each<[string, ItemType | undefined, boolean[]]>([
    ["[1, null]", "number", [false, false]],
    ['["a", null]', "text", [false, true]],
    ['["a", 1]', "text", [false, true]],
    ['["a", 1]', "mixed", [true, true]],
    ["[null]", undefined, [true]],
])("tells which items of %s have a type button, in a list of %s", (json, listType, expected) => {
    const { root } = readJson(json);
    if (root.kind !== "list") {
        throw new Error("The JSON must be a list.");
    }
    const holder: EntryHolder = { container: root, shape: {}, listType, templates: [], itemShapes: new Map() };
    expect(root.items.map((item) => hasTypeButton(holder, item))).toEqual(expected);
});

test("offers to update the template only for an item with extra fields", () => {
    const { list } = buildHolders('{ "dishes": [{ "name": "Pie" }, { "name": "Tea", "note": "hot" }] }');
    const [pie, tea] = list.container.kind === "list" ? list.container.items : [];

    expect(findUpdateLabel(list, pie)).toBeUndefined();
    expect(findUpdateLabel(list, tea)).toBe("Update Dish");
});

test("offers to edit a field in every copy only when the template has it", () => {
    const { list } = buildHolders('{ "dishes": [{ "name": "Pie" }, { "name": "Tea", "note": "hot" }] }');
    const tea = list.container.kind === "list" ? list.container.items[1] : undefined;
    if (tea?.value.kind !== "object") {
        throw new Error("The item must be an object.");
    }
    const rows: EntryHolder = {
        ...list,
        container: tea.value,
        listType: undefined,
        itemTemplate: undefined,
        templateObject: findEntryTemplateObject(list, tea),
        templateName: "Dish",
    };
    const [name, note] = tea.value.fields;

    expect([isExtraField(rows, name), findCopiesLabel(rows, name)]).toEqual([false, "Edit in every Dish..."]);
    expect([isExtraField(rows, note), findCopiesLabel(rows, note)]).toEqual([true, undefined]);
});

test("tells that a field is unique only where the items are compared", () => {
    const { root } = buildDocument(readJson('{ "code": "A1", "size": null, "parts": [] }'));
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const [code, size, parts] = root.fields;
    const unique: Shape = { isRequired: true, isUnique: true };
    const shape: Shape = {
        fields: new Map([
            ["code", unique],
            ["size", unique],
            ["parts", unique],
        ]),
    };
    const plain: EntryHolder = { container: root, shape, templates: [], itemShapes: new Map() };
    const item: EntryHolder = { ...plain, takesUnique: true };

    expect(findFieldSettings(item, code)).toEqual({ isRequired: true, isUnique: true });
    expect(findFieldSettings(item, size).isUnique).toBe(true); // a cleared number
    expect(findFieldSettings(item, parts)).toEqual({ isRequired: true });
    expect(findFieldSettings(plain, code)).toEqual({ isRequired: true });
});
