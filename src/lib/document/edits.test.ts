import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import {
    addField,
    addItem,
    copyShape,
    findParent,
    makeItemTemplate,
    moveEntry,
    removeEntry,
    renameField,
    replaceValue,
    retypeValue,
    changeSettings,
} from "./edits";
import type { Edit } from "./edits";
import { readJson, writeJson } from "./json";
import { readSchema, writeSchema } from "./schema";
import { buildId, copyValue } from "./value";
import type { JsonValue } from "./value";

const SHOP = '{\n  // in dollars\n  "price": 1.0, // with tax\n  "stock": 3,\n  "tags": ["a", "b", "c"]\n}\n';

test("replaces a value and keeps its id", () => {
    const shop = readDocument(SHOP);
    const price = findValue(shop.root, "price");
    const edited = replaceValue(shop, price.id, buildNumber("2.50"));
    expect(findValue(edited.root, "price").id).toBe(price.id);
    expect(writeJson(edited)).toBe(SHOP.replace("1.0", "2.50"));
});

test("shares every part that did not change", () => {
    const shop = readDocument(SHOP);
    const edited = replaceValue(shop, findValue(shop.root, "price").id, buildNumber("2"));
    expect(edited.root).not.toBe(shop.root);
    expect(findValue(edited.root, "tags")).toBe(findValue(shop.root, "tags"));
});

test("leaves the old document as it was", () => {
    const shop = readDocument(SHOP);
    removeEntry(shop, findValue(shop.root, "price").id);
    expect(writeJson(shop)).toBe(SHOP);
});

test("renames a field and keeps its place and comments", () => {
    expect(editFile(SHOP, (document) => renameField(document, findValue(document.root, "price").id, "cost"))).toBe(
        SHOP.replace("price", "cost"),
    );
});

test("renames a field back to the exact key of the file", () => {
    const text = '{ "caf\\u00e9": 1 }';
    const cafe = readDocument(text);
    if (cafe.root.kind !== "group") {
        throw new Error("Text must hold a group.");
    }
    const { key, keySource, value } = cafe.root.fields[0];
    const renamed = renameField(cafe, value.id, "bar");
    expect(writeJson(renameField(renamed, value.id, key, keySource))).toBe(text);
});

test("removes a field with its comments", () => {
    expect(editFile(SHOP, (document) => removeEntry(document, findValue(document.root, "price").id))).toBe(
        '{\n  "stock": 3,\n  "tags": ["a", "b", "c"]\n}\n',
    );
});

test("moves a field with its comments", () => {
    expect(editFile(SHOP, (document) => moveEntry(document, findValue(document.root, "price").id, 1))).toBe(
        '{\n  "stock": 3,\n  // in dollars\n  "price": 1.0, // with tax\n  "tags": ["a", "b", "c"]\n}\n',
    );
});

test("adds a field at an index", () => {
    expect(
        editFile('{\n  "a": 1\n}', (document) => addField(document, document.root.id, 0, "new", buildNumber("0"))),
    ).toBe('{\n  "new": 0,\n  "a": 1\n}');
});

test.each([
    [
        "adds an item in front",
        (document: JastriDocument) => addItem(document, document.root.id, 0, buildNumber("0")),
        "[0, 1, 2, 3]",
    ],
    [
        "adds an item at the end",
        (document: JastriDocument) => addItem(document, document.root.id, 3, buildNumber("4")),
        "[1, 2, 3, 4]",
    ],
    [
        "removes the first item",
        (document: JastriDocument) => removeEntry(document, findItem(document.root, 0).id),
        "[2, 3]",
    ],
    [
        "removes the last item",
        (document: JastriDocument) => removeEntry(document, findItem(document.root, 2).id),
        "[1, 2]",
    ],
    [
        "moves the last item to the front",
        (document: JastriDocument) => moveEntry(document, findItem(document.root, 2).id, 0),
        "[3, 1, 2]",
    ],
    [
        "moves the first item to the end",
        (document: JastriDocument) => moveEntry(document, findItem(document.root, 0).id, 2),
        "[2, 3, 1]",
    ],
])("%s and keeps the spaces even", (_name, edit, expected) => {
    expect(editFile("[1, 2, 3]", edit)).toBe(expected);
});

test("closes up a group once its last field is removed", () => {
    expect(editFile('{\n  "a": 1\n}\n', (document) => removeEntry(document, findValue(document.root, "a").id))).toBe(
        "{}\n",
    );
});

test("returns the same document when there is nothing to change", () => {
    const shop = readDocument(SHOP);
    const priceId = findValue(shop.root, "price").id;
    const missingId = buildId();
    expect(moveEntry(shop, priceId, 0)).toBe(shop);
    expect(removeEntry(shop, missingId)).toBe(shop);
    expect(replaceValue(shop, missingId, buildNumber("1"))).toBe(shop);
    expect(changeSettings(shop, priceId, { textType: undefined })).toBe(shop);
    expect(copyShape(shop, priceId, findValue(shop.root, "stock").id)).toBe(shop);
});

test("finds the group or list that holds a value", () => {
    const { root } = readJson(SHOP);
    const tags = findValue(root, "tags");
    expect(findParent(root, findItem(tags, 1).id)).toBe(tags);
    expect(findParent(root, root.id)).toBeUndefined();
});

// ============ settings ============

const EVENT = '{ "day": "2026-12-28", "note": "hi", "venue": { "opened": "1999-01-02" }, "dates": ["2026-12-28"] }';
const DATE = { textType: "dateTime" };

test("changes a text type and leaves the text", () => {
    const event = readDocument(EVENT);
    const edited = changeSettings(event, findValue(event.root, "day").id, { textType: "dateTime" });
    expect(edited.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
    expect(edited.root).toBe(event.root);
});

test("holds no shape once a text is plain again", () => {
    const event = readDatedEvent();
    const venue = findValue(event.root, "venue");
    const edited = changeSettings(event, findValue(venue, "opened").id, { textType: undefined });
    expect(edited.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
});

test("sets a limit and keeps the other settings", () => {
    const shop = readDocument(SHOP);
    const { id } = findValue(shop.root, "price");
    const limited = changeSettings(changeSettings(shop, id, { minimum: "0" }), id, { maximum: "9.50" });
    expect(limited.schema.rootShape.fields?.get("price")).toEqual({ minimum: "0", maximum: "9.50" });
    expect(changeSettings(limited, id, { minimum: "0" })).toBe(limited);

    const cleared = replaceValue(limited, id, { kind: "null", id });
    expect(cleared.schema.rootShape).toBe(limited.schema.rootShape);
    const unlimited = changeSettings(limited, id, { minimum: undefined, maximum: undefined });
    expect(unlimited.schema.rootShape).toEqual({ fields: new Map() });
});

test("gives a text inside a list no text type", () => {
    const event = readDocument(EVENT);
    expect(changeSettings(event, findItem(findValue(event.root, "dates"), 0).id, { textType: "dateTime" })).toBe(event);
});

test("gives a text that is the whole file a text type", () => {
    const text = readDocument('"2026-12-28"');
    expect(changeSettings(text, text.root.id, { textType: "dateTime" }).schema.rootShape).toEqual(DATE);
});

test("keeps the settings while a value is typed or moved", () => {
    const event = readDatedEvent();
    const { id } = findValue(event.root, "day");
    expect(replaceValue(event, id, { kind: "text", id, text: "" }).schema.rootShape).toBe(event.schema.rootShape);
    expect(moveEntry(event, id, 2).schema.rootShape).toBe(event.schema.rootShape);
});

test("renames a group with the settings of its fields", () => {
    const event = readDatedEvent();
    const edited = renameField(event, findValue(event.root, "venue").id, "place");
    expect(edited.schema.rootShape).toEqual({
        fields: new Map<string, unknown>([
            ["day", DATE],
            ["place", { fields: new Map([["opened", DATE]]) }],
        ]),
    });
});

test("removes a field with its settings", () => {
    const event = readDatedEvent();
    const edited = removeEntry(event, findValue(event.root, "venue").id);
    expect(edited.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
});

test("keeps the settings of a repeated key until the last field with it is removed", () => {
    const repeated = readDocument('{ "day": "a", "day": "b" }');
    const [first, second] = repeated.root.kind === "group" ? repeated.root.fields : [];
    const dated = changeSettings(repeated, first.value.id, { textType: "dateTime" });
    const once = removeEntry(dated, first.value.id);
    expect(once.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
    expect(removeEntry(once, second.value.id).schema.rootShape).toEqual({ fields: new Map() });
});

test("drops the settings when the type changes", () => {
    const event = readDatedEvent();
    const edited = retypeValue(event, findValue(event.root, "venue").id, buildNumber("0"));
    expect(findValue(edited.root, "venue").kind).toBe("number");
    expect(edited.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
});

test("copies the settings to a duplicate", () => {
    const event = readDatedEvent();
    const venue = findValue(event.root, "venue");
    const copy = copyValue(venue);
    const edited = copyShape(addField(event, event.root.id, 3, "venue2", copy), venue.id, copy.id);
    expect(edited.schema.rootShape.fields?.get("venue2")).toEqual({ fields: new Map([["opened", DATE]]) });
});

test("moves keywords that Jastri does not use when a field is renamed, and removes them with it", () => {
    const schema = readSchema('{ "properties": { "price": { "minimum": 0 } } }');
    const shop = { ...readDocument(SHOP), schema };
    const { id } = findValue(shop.root, "price");
    expect(writeSchema(renameField(shop, id, "cost").schema)).toBe(
        writeSchema(readSchema('{ "properties": { "cost": { "minimum": 0 } } }')),
    );
    expect(removeEntry(shop, id).schema.rootShape.fields).toEqual(new Map());
});

const DISHES = '{\n  "dishes": [\n    {"name": "Pie", "price": 9.5},\n    {"name": "Tea"},\n    7\n  ]\n}\n';

test("makes a template from an item, has the list follow it, and leaves the data alone", () => {
    const menu = readDocument(DISHES);
    const dishes = findValue(menu.root, "dishes");
    const edited = makeItemTemplate(menu, findItem(dishes, 0).id, "Dish");

    expect(edited.root).toBe(menu.root);
    expect(edited.schema.rootShape.fields?.get("dishes")).toMatchObject({ itemTemplateKey: "Dish" });
    const [template] = edited.schema.templates;
    expect(template).toMatchObject({ key: "Dish", name: "Dish" });
    expect(writeJson(addItem(edited, dishes.id, 3, copyValue(template.value)))).toBe(
        DISHES.replace("7", '7,\n    {"name": "", "price": 0}'),
    );
});

test("makes a template from an item of a list that is the root", () => {
    const list = readDocument('[{"name": "Pie"}]');
    const edited = makeItemTemplate(list, findItem(list.root, 0).id, "Dish");
    expect(edited.schema.rootShape).toMatchObject({ itemTemplateKey: "Dish" });
});

test("gives a template another key when the schema file has its name already", () => {
    const list = readDocument('[{"name": "Pie"}]');
    const { id } = findItem(list.root, 0);
    const once = makeItemTemplate({ ...list, schema: readSchema('{ "$defs": { "Dish": {} } }') }, id, "Dish");
    const twice = makeItemTemplate(once, id, "Dish");
    expect(twice.schema.templates.map(({ key }) => key)).toEqual(["Dish_2", "Dish_3"]);
});

test("makes no template from a primitive value, a field, or an item of a list inside a list", () => {
    const menu = readDocument('{"dishes": [7, [{"name": "Pie"}]], "seo": {}}');
    const dishes = findValue(menu.root, "dishes");
    const ids = [findItem(dishes, 0).id, findValue(menu.root, "seo").id, findItem(findItem(dishes, 1), 0).id];
    for (const id of ids) {
        expect(makeItemTemplate(menu, id, "Dish")).toBe(menu);
    }
});

// day and venue.opened are dates
function readDatedEvent(): JastriDocument {
    const event = readDocument(EVENT);
    const dated = changeSettings(event, findValue(event.root, "day").id, { textType: "dateTime" });
    return changeSettings(dated, findValue(findValue(event.root, "venue"), "opened").id, { textType: "dateTime" });
}

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

function editFile(text: string, edit: Edit): string {
    return writeJson(edit(readDocument(text)));
}

function findValue(group: JsonValue, key: string): JsonValue {
    if (group.kind === "group") {
        for (const field of group.fields) {
            if (field.key === key) {
                return field.value;
            }
        }
    }
    throw new Error(`The group must have the key ${key}.`);
}

function findItem(list: JsonValue, index: number): JsonValue {
    if (list.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    return list.items[index].value;
}

function buildNumber(text: string): JsonValue {
    return { kind: "number", id: buildId(), text };
}
