import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings, resolveShape } from "./edits";
import { isIdentifier } from "./identifier-text";
import { changeIdentifierStyle, fillIdentifiers, renewIdentifiers } from "./identifiers";
import { readJson, writeJson } from "./json";
import { linkCopy, makeTemplate } from "./template-edits";

import type { JsonValue } from "./value";

const PIE = '{ "id": "", "name": "", "parts": [{ "id": "" }, { "id": "x" }] }';

test("fills the blank IDs of one item, at any depth, and no other text", () => {
    const menu = readMenu(`[${PIE}, ${PIE}]`);
    const [pie] = findEntryValues(menu.root);
    const filled = fillIdentifiers(menu, pie.id);
    const [first, second] = JSON.parse(writeJson(filled));
    expect(isIdentifier(first.id, {})).toBe(true);
    expect(first.name).toBe("");
    expect(isIdentifier(first.parts[0].id, {})).toBe(true);
    expect(first.parts[1].id).toBe("x");
    expect(first.parts[0].id).not.toBe(first.id);
    expect(second).toEqual(JSON.parse(PIE));
    expect(filled.schema).toBe(menu.schema);
    expect(fillIdentifiers(filled, pie.id)).toBe(filled);
});

test("makes IDs in the style of their place", () => {
    const list = buildDocument(readJson('["", ""]'));
    const [first] = findEntryValues(list.root);
    const typed = changeSettings(list, first.id, { textType: "identifier", identifierFormat: "ulid" });
    const ulids = JSON.parse(writeJson(fillIdentifiers(typed, typed.root.id)));
    expect(ulids.map((text: string) => isIdentifier(text, { identifierFormat: "ulid" }))).toEqual([true, true]);
});

test("renews the IDs that are filled in, and leaves the blank ones", () => {
    const menu = readMenu(`[${PIE}]`);
    const [pie] = findEntryValues(menu.root);
    const [renewed] = JSON.parse(writeJson(renewIdentifiers(menu, pie.id)));
    expect(renewed.id).toBe("");
    expect(renewed.parts[0].id).toBe("");
    expect(isIdentifier(renewed.parts[1].id, {})).toBe(true);
});

test("finds the IDs of a copy in an object through its template", () => {
    const menu = readMenu(`{ "dishes": [${PIE}], "special": { "id": "", "name": "" } }`, "dishes");
    const [dishes, special] = findEntryValues(menu.root);
    const [pie] = findEntryValues(dishes);
    const withTemplate = makeTemplate(menu, pie.id, "Dish");
    const linked = linkCopy(withTemplate, special.id, withTemplate.schema.templates[0]);
    expect(isIdentifier(JSON.parse(writeJson(fillIdentifiers(linked, special.id))).special.id, {})).toBe(true);
    expect(fillIdentifiers(withTemplate, special.id)).toBe(withTemplate);
    expect(withTemplate.schema.templates[0].value).toMatchObject({ fields: [{ value: { text: "" } }, {}, {}] });
});

test("fills an item of a mixed list by its own settings, and an ID on its own", () => {
    const list = buildDocument(readJson('["", "", 1]'));
    const [first, second] = findEntryValues(list.root);
    const typed = changeSettings(list, first.id, { textType: "identifier" });
    const [filled] = JSON.parse(writeJson(fillIdentifiers(typed, typed.root.id)));
    expect(isIdentifier(filled, {})).toBe(true);
    expect(fillIdentifiers(typed, second.id)).toBe(typed);
    expect(fillIdentifiers(typed, -1)).toBe(typed);
});

const UUID = "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70";
const DISHES = `[{ "id": "${UUID}" }, { "id": "user-1" }, { "id": "" }, { "id": "${UUID}" }]`;

test("changes the IDs of a field with its format, and the texts that link to them", () => {
    const { document, id } = readDishes();
    const restyled = changeIdentifierStyle(document, id, { identifierFormat: "ulid" });
    const { dishes, favorite, note } = JSON.parse(writeJson(restyled.document));
    expect(isIdentifier(dishes[0].id, { identifierFormat: "ulid" })).toBe(true);
    expect(dishes.map((dish: { id: string }) => dish.id)).toEqual([dishes[0].id, "user-1", "", dishes[0].id]);
    expect(favorite).toBe(dishes[0].id);
    expect(note).toBe(`See ${UUID}`);
    expect(restyled).toMatchObject({ changedCount: 2, linkCount: 1 });
    expect(resolveShape(restyled.document, id)).toMatchObject({ textType: "identifier", identifierFormat: "ulid" });
});

test("changes the IDs in the data from the page of their template", () => {
    const { document, id } = readDishes();
    const [dishes] = findEntryValues(document.root);
    const made = makeTemplate(document, findEntryValues(dishes)[0].id, "Dish");
    const [template] = made.schema.templates;
    const [idOnPage] = findEntryValues(template.value);
    const { document: restyled } = changeIdentifierStyle(made, idOnPage.id, { isCompact: true }, template.key);
    const compact = UUID.replaceAll("-", "");
    expect(JSON.parse(writeJson(restyled))).toMatchObject({ dishes: [{ id: compact }, {}, {}, {}], favorite: compact });
    expect(resolveShape(restyled, id).isCompact).toBe(true);
    expect(restyled.schema.templates[0].value).toBe(template.value);
});

test("changes nothing for the style that a field has, or for an unknown id", () => {
    const { document, id } = readDishes();
    expect(changeIdentifierStyle(document, id, {}).document).toBe(document);
    expect(changeIdentifierStyle(document, -1, { isCompact: true }).document).toBe(document);
});

function readDishes(): { document: JastriDocument; id: number } {
    const text = `{ "dishes": ${DISHES}, "favorite": "${UUID}", "note": "See ${UUID}" }`;
    const document = buildDocument(readJson(text));
    const [{ id }] = findEntryValues(findEntryValues(findEntryValues(document.root)[0])[0]);
    return { document: changeSettings(document, id, { textType: "identifier" }), id };
}

// the "id" of each dish and of each of its parts is an ID
function readMenu(text: string, listKey?: string): JastriDocument {
    const document = buildDocument(readJson(text));
    const list = listKey === undefined ? document.root : findEntryValues(document.root)[0];
    const [dishId, , parts] = findEntryValues(findEntryValues(list)[0]);
    const [partId] = findEntryValues(findEntryValues(parts)[0]);
    const typed = changeSettings(document, dishId.id, { textType: "identifier" });
    return changeSettings(typed, partId.id, { textType: "identifier" });
}

function findEntryValues(value: JsonValue): JsonValue[] {
    if (value.kind === "object") {
        return value.fields.map((field) => field.value);
    }
    return value.kind === "list" ? value.items.map((item) => item.value) : [];
}
