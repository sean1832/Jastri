import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeItemSettings, findItems } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import type { Template } from "../document/template";
import { buildId } from "../document/value";
import type { JsonValue } from "../document/value";
import { buildListName, changeItemType, countItemLosses, getItemType, setItemType, startItemType } from "./item-type";
import type { ItemType } from "./item-type";

test("names a list by its item type", () => {
    expect(buildListName(undefined)).toBe("List");
    expect(buildListName("mixed")).toBe("Mixed list");
    expect(buildListName("dateTime")).toBe("List of Date and time");
    expect(buildListName(buildDish())).toBe("List of Dish");
});

test("tells the text type of a list, but only of a list of texts", () => {
    expect(readItemType('["#fff"]', "color")).toBe("color");
    expect(readItemType("[1]", "color")).toBe("number");
});

test.each<[string, ItemType, string, number]>([
    ['["1", "2.50", null]', "number", "[1, 2.50, null]", 0],
    ['["1", "two"]', "number", "[1, 0]", 1],
    ['["apple", { "name": "something" }]', "text", '["apple", ""]', 1],
    ["[1, true]", "color", '["1", "true"]', 0],
    ['["a", 1]', "mixed", '["a", 1]', 0],
])("changes %s to %s", (text, itemType, expected, lossCount) => {
    const document = buildDocument(readJson(text));
    const changed = changeItemType(document, document.root.id, itemType);
    expect(writeJson(changed)).toBe(expected);
    expect(countItemLosses(findItems(document, document.root.id), itemType)).toBe(lossCount);
    expect(readRootItemType(changed)).toBe(itemType);
});

test("keeps the ids of the items it changes, so their rows stay", () => {
    const document = buildDocument(readJson('["1", "2"]'));
    const changed = changeItemType(document, document.root.id, "number");
    expect(readItemIds(changed.root)).toEqual(readItemIds(document.root));
});

test("changes every list that shares the settings", () => {
    const document = buildDocument(readJson('[{ "sizes": ["1"] }, { "sizes": ["2", "3"] }]'));
    const changed = changeItemType(document, findSizes(document, 1).id, "number");
    expect(writeJson(changed)).toBe('[{ "sizes": [1] }, { "sizes": [2, 3] }]');
});

test("drops the settings of the old type, and gives them to the lists that the items become", () => {
    const document = buildDocument(readJson("[1, 2]"));
    const { id } = document.root;
    const limited = changeItemSettings(document, id, { minimum: "0" });
    expect(changeItemType(limited, id, "text").schema.rootShape).toEqual({ itemKind: "text" });
    expect(changeItemType(limited, id, "list").schema.rootShape).toEqual({
        itemKind: "list",
        items: { items: { minimum: "0" } },
    });

    const [first, second] = readItemIds(document.root);
    const mixed = changeItemType(limited, id, "mixed");
    expect(mixed.schema.rootShape).toEqual({ itemKind: "mixed" });
    expect(mixed.schema.itemShapes).toEqual(new Map([first, second].map((itemId) => [itemId, { minimum: "0" }])));
    expect(changeItemType(mixed, id, "number").schema).toMatchObject({
        rootShape: { itemKind: "number" },
        itemShapes: new Map(),
    });
});

test.each<[string, string, number]>([
    ['[{ "size": 2 }, null]', '[{ "size": 2 }, null]', 0],
    ['["", "red"]', '[{ "name": "" }, { "name": "" }]', 1],
])("changes %s to a list of a template", (text, expected, lossCount) => {
    const dish = buildDish();
    const document = buildDocument(readJson(text));
    const withDish = { ...document, schema: { ...document.schema, templates: [dish] } };
    const changed = changeItemType(withDish, document.root.id, dish);
    expect(readItemIds(changed.root)).toEqual(readItemIds(document.root));
    expect(readJson(writeJson(changed)).root).toMatchObject(withoutIds(readJson(expected).root));
    expect(countItemLosses(findItems(withDish, document.root.id), dish)).toBe(lossCount);
    expect(readRootItemType(changed)).toBe(dish);
    expect(changeItemType(changed, document.root.id, "object").schema.rootShape).toEqual({ itemKind: "object" });
});

test("offers the texts of a list as options, and none for an empty list", () => {
    const document = buildDocument(readJson('["red", "blue"]'));
    const choice = changeItemType(document, document.root.id, "choice");
    expect(choice.schema.rootShape.items).toEqual({ textType: "choice", options: ["red", "blue"] });

    const empty = buildDocument(readJson("[]"));
    const emptyChoice = setItemType(empty, empty.root.id, "choice");
    expect(emptyChoice.schema.rootShape.items?.options).toBeUndefined();
    expect(readRootItemType(emptyChoice)).toBe("choice");
});

test("starts an item type only where the other lists that share it hold nothing else", () => {
    const alone = buildDocument(readJson('[{ "sizes": [] }, { "sizes": ["S"] }]'));
    const { id } = findSizes(alone, 0);
    expect(startItemType(alone, id, "number")).toBe(alone);
    const { rootShape } = startItemType(alone, id, "color").schema;
    expect(rootShape.items?.fields?.get("sizes")).toEqual({ itemKind: "text", items: { textType: "color" } });
});

function buildDish(): Template {
    const name = { key: "name", value: { kind: "text", id: buildId(), text: "" } } as const;
    return { key: "Dish", name: "Dish", value: { kind: "object", id: buildId(), fields: [name] }, shape: {} };
}

// plain data, to compare without spacing
function withoutIds(value: JsonValue): object {
    if (value.kind === "object") {
        return { fields: value.fields.map(({ key, value: inner }) => ({ key, value: withoutIds(inner) })) };
    }
    if (value.kind === "list") {
        return { items: value.items.map((item) => ({ value: withoutIds(item.value) })) };
    }
    const { id, ...data } = value;
    return data;
}

function readItemType(text: string, textType: "color"): ItemType | undefined {
    const { root } = readJson(text);
    return root.kind === "list" ? getItemType(root, { items: { textType } }, []) : undefined;
}

function readRootItemType({ root, schema }: JastriDocument): ItemType | undefined {
    return root.kind === "list" ? getItemType(root, schema.rootShape, schema.templates) : undefined;
}

function readItemIds(root: JsonValue): readonly number[] {
    return root.kind === "list" ? root.items.map(({ value }) => value.id) : [];
}

function findSizes({ root }: JastriDocument, index: number): JsonValue {
    const dish = root.kind === "list" ? root.items[index].value : root;
    return dish.kind === "object" ? dish.fields[0].value : dish;
}
