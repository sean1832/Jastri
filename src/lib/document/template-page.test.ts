import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { addField, changeSettings, findValue, renameField, replaceValue, resolveShape, retypeValue } from "./edits";
import { readJson } from "./json";
import { makeTemplate } from "./template-edits";
import type { Template } from "./template";
import { buildTemplatePage, editTemplatePage } from "./template-page";
import { buildId } from "./value";
import type { JsonValue } from "./value";

test("edits the fields and default values of a template, and leaves the data alone", () => {
    const menu = readMenu();
    const price = findField(getTemplate(menu).value, "price");
    const edited = editTemplatePage(menu, "Dish", (page) => {
        const added = addField(page, page.root.id, 1, "note", buildText("none"));
        return replaceValue(added, price.id, { kind: "number", id: price.id, text: "5" });
    });
    expect(edited.root).toBe(menu.root);
    expect(getTemplate(edited).value).toMatchObject({
        fields: [{ key: "name" }, { key: "note", value: { text: "none" } }, { key: "price", value: { text: "5" } }],
    });
});

test("changes the settings that every copy shares, and moves them with a renamed field", () => {
    const menu = readMenu();
    const price = findField(getTemplate(menu).value, "price");
    const limited = editTemplatePage(menu, "Dish", (page) => changeSettings(page, price.id, { maximum: "50" }));
    const copyPrice = findField(getDish(menu, 0), "price");
    expect(resolveShape(limited, copyPrice.id)).toEqual({ maximum: "50" });

    const renamed = editTemplatePage(limited, "Dish", (page) => renameField(page, price.id, "cost"));
    expect(getTemplate(renamed).shape.fields).toEqual(new Map([["cost", { maximum: "50" }]]));
});

test("keeps the settings of the items of a mixed list in the data", () => {
    const menu = readMenu();
    const mixed = findField(menu.root, "mix");
    const item = mixed.kind === "list" ? mixed.items[0].value : mixed;
    const colored = changeSettings(menu, item.id, { textType: "color" });
    const price = findField(getTemplate(menu).value, "price");
    const edited = editTemplatePage(colored, "Dish", (page) => retypeValue(page, price.id, buildText("")));
    expect(getTemplate(edited)).not.toBe(getTemplate(colored));
    expect(edited.schema.itemShapes).toBe(colored.schema.itemShapes);
    expect(edited.schema.itemShapes.size).toBe(1);
});

test("changes a template through a copy of it inside itself", () => {
    const menu = readMenu();
    const template = getTemplate(menu);
    const side = readJson('{ "name": "", "price": 0 }').root;
    const nested = editTemplatePage(menu, "Dish", (page) => {
        const added = addField(page, page.root.id, 2, "side", side);
        const fields = new Map([["side", { templateKey: template.key }]]);
        return { ...added, schema: { ...added.schema, rootShape: { fields } } };
    });
    const limited = editTemplatePage(nested, "Dish", (page) => {
        return changeSettings(page, findField(side, "price").id, { minimum: "1" });
    });
    expect(getTemplate(limited).shape.fields?.get("price")).toEqual({ minimum: "1" });
    expect(getTemplate(limited).shape.fields?.get("side")).toEqual({ templateKey: "Dish" });
});

test("returns the document from before when an edit is taken back, so no undo step is left", () => {
    const menu = readMenu();
    const pageBefore = buildTemplatePage(menu, getTemplate(menu));
    const added = editTemplatePage(menu, "Dish", (page) => addField(page, page.root.id, 0, "x", buildText("")));
    expect(added).not.toBe(menu);
    expect(editTemplatePage(added, "Dish", () => pageBefore, menu)).toBe(menu);
    expect(editTemplatePage(menu, "Dish", (page) => page)).toBe(menu);
    expect(editTemplatePage(menu, "Gone", (page) => addField(page, page.root.id, 0, "x", buildText("")))).toBe(menu);
});

test("refuses to turn a template into another kind of value", () => {
    const menu = readMenu();
    expect(editTemplatePage(menu, "Dish", (page) => ({ ...page, root: buildText("") }))).toBe(menu);
});

// a list whose first item made the template, and a mixed list beside it
function readMenu(): JastriDocument {
    const text = '{ "dishes": [{ "name": "Pie", "price": 9 }, { "name": "Tea" }], "mix": ["red", 7] }';
    const menu = buildDocument(readJson(text));
    return makeTemplate(menu, getDish(menu, 0).id, "Dish");
}

function getTemplate({ schema }: JastriDocument): Template {
    return schema.templates[0];
}

function getDish({ root }: JastriDocument, index: number): JsonValue {
    const dishes = findField(root, "dishes");
    const id = dishes.kind === "list" ? dishes.items[index].value.id : -1;
    return findValue(root, id) ?? root;
}

function findField(object: JsonValue, key: string): JsonValue {
    const field = object.kind === "object" ? object.fields.find((other) => other.key === key) : undefined;
    if (field === undefined) {
        throw new Error(`The value must have ${key}.`);
    }
    return field.value;
}

function buildText(text: string): JsonValue {
    return { kind: "text", id: buildId(), text };
}
