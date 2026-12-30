import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import type { Entry } from "../document/value";
import {
    findCopiesLabel,
    findEntryTemplate,
    findEntryTemplateObject,
    findLinkedTemplate,
    findTypeName,
    findUpdateLabel,
    isExtraField,
} from "./entry-settings";
import type { EntryHolder } from "./entry-settings";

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
    expect(findTypeName(file, dishes)).toBe("List of Dish");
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
