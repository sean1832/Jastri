import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import {
    addField,
    addFields,
    addItem,
    addItems,
    changeFieldSettings,
    changeItemSettings,
    copyShape,
    findOuterIds,
    findParent,
    findRenameStart,
    findSharingValues,
    moveEntry,
    removeEntries,
    removeEntry,
    renameField,
    replaceValue,
    replaceValues,
    resolveShape,
    retypeValue,
    changeSettings,
} from "./edits";
import type { Edit } from "./edits";
import { readJson, writeJson } from "./json";
import { buildSavedSchema } from "./saved-schema";
import { readSchema, writeSchema } from "./schema";
import type { Schema } from "./schema";
import { EVERY_ITEM, findShape } from "./shape";
import { makeMixedList } from "./shape-home";
import { buildId, copyValue } from "./value";
import type { JsonValue, PrimitiveValue } from "./value";

const SHOP = '{\n  // in dollars\n  "price": 1.0, // with tax\n  "stock": 3,\n  "tags": ["a", "b", "c"]\n}\n';

test("replaces a value and keeps its id", () => {
    const shop = readDocument(SHOP);
    const price = findValue(shop.root, "price");
    const edited = replaceValue(shop, price.id, buildNumber("2.50"));
    expect(findValue(edited.root, "price").id).toBe(price.id);
    expect(writeJson(edited)).toBe(SHOP.replace("1.0", "2.50"));
});

test("replaces several values, and keeps their ids", () => {
    const order = readDocument('{ "price": 1.0, "line": { "cost": 2 }, "box": { "size": 3 } }');
    const price = findValue(order.root, "price");
    const cost = findValue(findValue(order.root, "line"), "cost");
    const newValues = new Map<number, PrimitiveValue>([
        [price.id, { kind: "number", id: 0, text: "9" }],
        [cost.id, { kind: "null", id: 0 }],
    ]);
    const edited = replaceValues(order, newValues);
    expect(writeJson(edited)).toBe('{ "price": 9, "line": { "cost": null }, "box": { "size": 3 } }');
    expect(findValue(findValue(edited.root, "line"), "cost").id).toBe(cost.id);
    expect(findValue(edited.root, "box")).toBe(findValue(order.root, "box"));
    expect(replaceValues(order, new Map())).toBe(order);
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
    if (cafe.root.kind !== "object") {
        throw new Error("Text must hold an object.");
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

test("adds several fields laid out like the others", () => {
    const shop = readDocument(SHOP);
    const newFields = [
        { key: "color", value: buildNumber("1") },
        { key: "size", value: buildNumber("2") },
    ];
    expect(writeJson(addFields(shop, shop.root.id, 1, newFields))).toBe(
        SHOP.replace('  "stock"', '  "color": 1,\n  "size": 2,\n  "stock"'),
    );
    expect(addFields(shop, -1, 0, newFields)).toBe(shop);
});

test("adds several items at the start of a list on one line", () => {
    const shop = readDocument(SHOP);
    const tags = findValue(shop.root, "tags");
    const edited = addItems(shop, tags.id, 0, [buildNumber("1"), buildNumber("2")]);
    expect(writeJson(edited)).toBe(SHOP.replace('["a"', '[1, 2, "a"'));
    expect(addItems(shop, shop.root.id, 0, [buildNumber("1")])).toBe(shop);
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

test("closes up an object once its last field is removed", () => {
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

test("finds the object or list that holds a value", () => {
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

test("renames an object with the settings of its fields", () => {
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
    const [first, second] = repeated.root.kind === "object" ? repeated.root.fields : [];
    const dated = changeSettings(repeated, first.value.id, { textType: "dateTime" });
    const once = removeEntry(dated, first.value.id);
    expect(once.schema.rootShape).toEqual({ fields: new Map([["day", DATE]]) });
    expect(removeEntry(once, second.value.id).schema.rootShape).toEqual({ fields: new Map() });
});

test("removes several fields and items at once, with their settings and comments", () => {
    const shop = readDocument(SHOP);
    const price = findValue(shop.root, "price");
    const tags = findValue(shop.root, "tags");
    const limited = changeSettings(shop, price.id, { minimum: "1" });

    const edited = removeEntries(limited, new Set([price.id, findItem(tags, 0).id, findItem(tags, 2).id]));

    expect(writeJson(edited)).toBe('{\n  "stock": 3,\n  "tags": ["b"]\n}\n');
    expect(edited.schema.rootShape).toEqual({ fields: new Map() });
});

test("keeps the settings of the items when an item is removed along with its fields", () => {
    const trips = readTrips();
    const item = findItem(trips.root, 1);

    const edited = removeEntries(trips, new Set([findValue(item, "day").id, item.id]));

    expect(edited.schema).toBe(trips.schema);
    expect(edited).toEqual(removeEntry(trips, item.id));
});

test("finds the values that are not inside another one", () => {
    const trips = readTrips();
    const first = findItem(trips.root, 0);
    const second = findItem(trips.root, 1);
    const ids = new Set([findValue(second, "day").id, findValue(first, "day").id, first.id, -1]);

    expect([...findOuterIds(trips.root, ids)]).toEqual([first.id, findValue(second, "day").id]);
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
    const schema = readFileSchema('{ "properties": { "price": { "minimum": 0 } } }');
    const shop = { ...readDocument(SHOP), schema };
    const { id } = findValue(shop.root, "price");
    expect(writeSchema(buildSavedSchema(renameField(shop, id, "cost")))).toBe(
        writeSchema(readSchema('{ "properties": { "cost": { "minimum": 0 } } }')),
    );
    expect(removeEntry(shop, id).schema.rootShape.fields).toEqual(new Map());
});

// ============ settings of items ============

const TRIPS = '[{ "day": "a", "stops": [{ "at": "x" }] }, { "day": "b", "stops": [{ "at": "y" }] }, {}]';
const AT = ["stops", EVERY_ITEM, "at"] as const;

test("shares the settings of an item with every item of its list", () => {
    const trips = readTrips();
    expect(findShape(trips.schema.rootShape, [EVERY_ITEM, "day"])).toEqual(DATE);
    expect(resolveShape(trips, findValue(findItem(trips.root, 1), "day").id)).toEqual(DATE);
    expect(findShape(trips.schema.rootShape, [EVERY_ITEM, ...AT])).toEqual({ maximum: "5" });
});

test("finds the values that share their settings", () => {
    const trips = readTrips();
    const days = findSharingValues(trips, findValue(findItem(trips.root, 0), "day").id);
    expect(days).toEqual([findValue(findItem(trips.root, 0), "day"), findValue(findItem(trips.root, 1), "day")]);
});

test("keeps shared settings when one item changes its type, loses the field, or is removed", () => {
    const trips = readTrips();
    const item = findItem(trips.root, 0);
    const day = findValue(item, "day");
    const edits: Edit[] = [
        (document) => retypeValue(document, day.id, buildNumber("1")),
        (document) => removeEntry(document, day.id),
        (document) => removeEntry(document, item.id),
    ];
    for (const edit of edits) {
        expect(edit(trips).schema).toBe(trips.schema);
    }
});

test("keeps the type and the settings of the items when the last item is removed", () => {
    const dates = readDocument('["2026-12-28"]');
    const { id } = findItem(dates.root, 0);
    const dated = changeSettings(dates, id, { textType: "dateTime" });
    expect(removeEntry(dated, id).schema.rootShape).toEqual({ itemKind: "text", items: DATE });
});

test.each([
    ['["red", "blue"]', "text"],
    ['["red", 1]', "mixed"],
    ["[null]", undefined],
])("leaves %s without items, as a list of %s", (text, itemKind) => {
    const document = readDocument(text);
    const items = document.root.kind === "list" ? document.root.items : [];
    const ids = new Set(items.map(({ value }) => value.id));
    expect(removeEntries(document, ids).schema.rootShape.itemKind).toBe(itemKind);
});

test("gives no item type to lists that share their settings but not their type", () => {
    const document = readDocument('[["red"], [1]]');
    const { id } = findItem(findItem(document.root, 0), 0);
    expect(removeEntry(document, id).schema).toBe(document.schema);
});

test("moves the settings with the last field that has them, but not over those of a field with the new key", () => {
    const list = readDocument('[{ "day": "a" }, { "date": "b" }]');
    const day = findValue(findItem(list.root, 0), "day");
    const dated = changeSettings(list, day.id, { textType: "dateTime" });
    expect(renameField(dated, day.id, "start").schema.rootShape.items?.fields).toEqual(new Map([["start", DATE]]));

    const both = changeSettings(dated, findValue(findItem(list.root, 1), "date").id, { textType: "color" });
    const renamed = renameField(both, day.id, "date");
    expect(renamed.schema.rootShape.items?.fields).toEqual(new Map([["date", { textType: "color" }]]));
});

test("keeps the shared settings when the items are renamed one after another", () => {
    const trips = readTrips();
    const first = typeName(trips, findValue(findItem(trips.root, 0), "day").id, "day", "date");
    expect(findShape(first.schema.rootShape, [EVERY_ITEM, "date"])).toEqual(DATE);
    expect(findShape(first.schema.rootShape, [EVERY_ITEM, "day"])).toEqual(DATE);
    const both = typeName(first, findValue(findItem(trips.root, 1), "day").id, "day", "date");
    expect([...(both.schema.rootShape.items?.fields?.keys() ?? [])]).toEqual(["stops", "date"]);
    expect(findShape(both.schema.rootShape, [EVERY_ITEM, "date"])).toEqual(DATE);
});

test("takes nothing from a key that is only passed while typing", () => {
    const list = readDocument('[{ "day": "a", "new": 1 }, { "day": "b", "star": "c" }]');
    const dated = changeSettings(list, findValue(findItem(list.root, 0), "day").id, { textType: "dateTime" });
    const star = findValue(findItem(list.root, 1), "star");
    const both = changeSettings(dated, star.id, { textType: "color" });
    const color = { textType: "color" };

    const renamed = typeName(both, findValue(findItem(list.root, 0), "day").id, "day", "start");
    expect(renamed.schema.rootShape.items?.fields).toEqual(
        new Map<string, unknown>([
            ["day", DATE],
            ["star", color],
            ["start", DATE],
        ]),
    );
    const named = typeName(both, findValue(findItem(list.root, 0), "new").id, "new", "start");
    expect(named.schema.rootShape.items?.fields?.has("start")).toBe(false);
});

test("leaves the shared settings alone when a name is typed and put back", () => {
    const trips = readTrips();
    const { id } = findValue(findItem(trips.root, 0), "day");
    const typed = typeName(trips, id, "day", "date");
    expect(renameField(typed, id, "day", undefined, findRenameStart(trips, id)).schema.rootShape).toEqual(
        trips.schema.rootShape,
    );
});

test("gives the settings of a value to the items of a list made of it", () => {
    const event = readDatedEvent();
    const { id } = findValue(event.root, "day");
    const list: JsonValue = {
        kind: "list",
        id: buildId(),
        items: [{ value: { kind: "text", id: buildId(), text: "a" } }],
    };
    expect(retypeValue(event, id, list).schema.rootShape.fields?.get("day")).toEqual({ items: DATE });
});

test("keeps the item type that is set when an item of another kind comes in", () => {
    const document = readDocument("[1, 2]");
    const { id } = document.root;
    const numbers = changeSettings(document, id, { itemKind: "number" });
    const text: JsonValue = { kind: "text", id: buildId(), text: "a" };
    expect(addItem(numbers, id, 2, text).schema).toBe(numbers.schema);
    expect(retypeValue(numbers, findItem(numbers.root, 0).id, text).schema).toBe(numbers.schema);
});

const MIXED = '{"tags": ["#fff", "b", {"at": "x", "sub": ["c", 1]}]}';

test("gives an item of a mixed list settings of its own", () => {
    const document = readDocument(MIXED);
    const tags = findValue(document.root, "tags");
    const [first, second, object] = [0, 1, 2].map((index) => findItem(tags, index));
    const colored = changeSettings(document, first.id, { textType: "color" });
    expect(resolveShape(colored, first.id)).toEqual({ textType: "color" });
    expect(resolveShape(colored, second.id)).toEqual({});
    expect(colored.schema.rootShape.fields?.get("tags")).toEqual({ itemKind: "mixed" });

    const dated = changeSettings(colored, findValue(object, "at").id, { textType: "dateTime" });
    expect(dated.schema.itemShapes.get(object.id)?.fields).toEqual(new Map([["at", DATE]]));
    expect(changeSettings(dated, first.id, { textType: undefined }).schema.itemShapes.has(first.id)).toBe(false);
});

test("moves, duplicates, and removes an item with its own settings", () => {
    const document = readDocument(MIXED);
    const tags = findValue(document.root, "tags");
    const object = findItem(tags, 2);
    const sub = findItem(findValue(object, "sub"), 0);
    const colored = changeSettings(document, sub.id, { textType: "color" });
    expect(resolveShape(moveEntry(colored, object.id, 0), sub.id)).toEqual({ textType: "color" });

    const copy = copyValue(object);
    const added = copyShape(addItem(colored, tags.id, 3, copy), object.id, copy.id);
    expect(resolveShape(added, findItem(findValue(copy, "sub"), 0).id)).toEqual({ textType: "color" });
    expect(removeEntry(colored, object.id).schema.itemShapes.size).toBe(0);
});

test("copies shared settings to every item when their list is made mixed, and to its like in other items", () => {
    const document = readDocument('[{ "tags": ["a", "b"] }, { "tags": ["c"] }]');
    const [first, second] = [0, 1].map((index) => findValue(findItem(document.root, index), "tags"));
    const colored = changeSettings(document, findItem(first, 0).id, { textType: "color" });
    const mixed = makeMixedList(colored, first.id);
    expect(findShape(mixed.schema.rootShape, [EVERY_ITEM, "tags"])).toEqual({ itemKind: "mixed" });
    for (const item of [findItem(first, 0), findItem(first, 1), findItem(second, 0)]) {
        expect(resolveShape(mixed, item.id)).toEqual({ textType: "color" });
    }
    const plain = changeSettings(mixed, findItem(first, 0).id, { textType: undefined });
    expect(resolveShape(plain, findItem(first, 1).id)).toEqual({ textType: "color" });
});

test("drops the own settings of an item that changes its type", () => {
    const document = readDocument('["a", 1]');
    const { id } = findItem(document.root, 0);
    const colored = changeSettings(document, id, { textType: "color" });
    expect(retypeValue(colored, id, buildNumber("2")).schema.itemShapes.size).toBe(0);
});

test("sets the settings of the items of an empty list", () => {
    const empty = readDocument("[]");
    expect(changeItemSettings(empty, empty.root.id, { textType: "dateTime" }).schema.rootShape).toEqual({
        items: DATE,
    });
});

// every day is a date, every at has a max
function readTrips(): JastriDocument {
    const trips = readDocument(TRIPS);
    const item = findItem(trips.root, 0);
    const dated = changeSettings(trips, findValue(item, "day").id, { textType: "dateTime" });
    return changeSettings(dated, findValue(findItem(findValue(item, "stops"), 0), "at").id, { maximum: "5" });
}

// day and venue.opened are dates
function readDatedEvent(): JastriDocument {
    const event = readDocument(EVENT);
    const dated = changeSettings(event, findValue(event.root, "day").id, { textType: "dateTime" });
    return changeSettings(dated, findValue(findValue(event.root, "venue"), "opened").id, { textType: "dateTime" });
}

// one edit per letter, as the name box does
function typeName(document: JastriDocument, id: number, oldKey: string, newKey: string): JastriDocument {
    const start = findRenameStart(document, id);
    let typed = document;
    for (let length = oldKey.length - 1; length > 0; length -= 1) {
        typed = renameField(typed, id, oldKey.slice(0, length), undefined, start);
    }
    for (let length = 1; length <= newKey.length; length += 1) {
        typed = renameField(typed, id, newKey.slice(0, length), undefined, start);
    }
    return typed;
}

function readFileSchema(text: string): Schema {
    return { ...readSchema(text), itemShapes: new Map() };
}

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

function editFile(text: string, edit: Edit): string {
    return writeJson(edit(readDocument(text)));
}

function findValue(object: JsonValue, key: string): JsonValue {
    if (object.kind === "object") {
        for (const field of object.fields) {
            if (field.key === key) {
                return field.value;
            }
        }
    }
    throw new Error(`The object must have the key ${key}.`);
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

test("describes a field, and nothing else", () => {
    const shop = readDocument(SHOP);
    const price = findValue(shop.root, "price");
    const described = changeFieldSettings(shop, price.id, { description: "With tax" });

    expect(resolveShape(described, price.id).description).toBe("With tax");
    expect(described.root).toBe(shop.root);
    expect(changeFieldSettings(described, price.id, { description: "With tax" })).toBe(described);
    expect(changeFieldSettings(shop, shop.root.id, { description: "Shop" })).toBe(shop);
    const tag = findItem(findValue(shop.root, "tags"), 0);
    expect(changeFieldSettings(shop, tag.id, { description: "Tag" })).toBe(shop);
});

test("keeps the description of a field through another type and another key", () => {
    const shop = readDocument(SHOP);
    const { id } = findValue(shop.root, "price");
    const limited = changeSettings(changeFieldSettings(shop, id, { description: "With tax" }), id, { minimum: "1" });

    const retyped = retypeValue(limited, id, { kind: "text", id: buildId(), text: "free" });
    expect(retyped.schema.rootShape.fields?.get("price")).toEqual({ description: "With tax" });

    const list: JsonValue = { kind: "list", id: buildId(), items: [{ value: buildNumber("1.0") }] };
    const wrapped = retypeValue(limited, id, list);
    expect(wrapped.schema.rootShape.fields?.get("price")).toEqual({ description: "With tax", items: { minimum: "1" } });

    const renamed = renameField(limited, id, "cost");
    expect(renamed.schema.rootShape.fields?.get("cost")).toEqual({ description: "With tax", minimum: "1" });
});

test("copies the settings of a field with its description", () => {
    const shop = readDocument(SHOP);
    const { id } = findValue(shop.root, "price");
    const limited = changeSettings(changeFieldSettings(shop, id, { description: "With tax" }), id, { minimum: "1" });
    const copied = copyShape(limited, id, findValue(shop.root, "stock").id);
    expect(copied.schema.rootShape.fields?.get("stock")).toEqual({ description: "With tax", minimum: "1" });
});

test("keeps a field required through another type, and in a duplicate", () => {
    const shop = readDocument(SHOP);
    const { id } = findValue(shop.root, "price");
    const required = changeFieldSettings(shop, id, { isRequired: true });

    const retyped = retypeValue(required, id, { kind: "text", id: buildId(), text: "free" });
    expect(retyped.schema.rootShape.fields?.get("price")).toEqual({ isRequired: true });
    const copied = copyShape(required, id, findValue(shop.root, "stock").id);
    expect(copied.schema.rootShape.fields?.get("stock")).toEqual({ isRequired: true });
    expect(changeFieldSettings(required, id, { isRequired: undefined }).schema.rootShape.fields?.size).toBe(0);
});
