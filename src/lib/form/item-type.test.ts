import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeItemSettings } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import type { JsonValue } from "../document/value";
import { buildListName, changeItemType, convertToList, countItemLosses, getItemType, setItemType } from "./item-type";
import type { ItemType } from "./item-type";

test("names a list by its item type", () => {
    expect(buildListName("mixed")).toBe("Mixed list");
    expect(buildListName("dateTime")).toBe("List of Date and time");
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
    expect(countItemLosses(document, document.root.id, itemType)).toBe(lossCount);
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

test("offers the texts of a list as options, and none for an empty list", () => {
    const document = buildDocument(readJson('["red", "blue"]'));
    const choice = changeItemType(document, document.root.id, "choice");
    expect(choice.schema.rootShape.items).toEqual({ textType: "choice", options: ["red", "blue"] });

    const empty = buildDocument(readJson("[]"));
    const emptyChoice = setItemType(empty, empty.root.id, "choice");
    expect(emptyChoice.schema.rootShape.items?.options).toBeUndefined();
    expect(readRootItemType(emptyChoice)).toBe("choice");
});

test.each<[string, ItemType, string | null]>([
    ['"39"', "number", "[\n  39\n]"],
    ['"red"', "mixed", '[\n  "red"\n]'],
    ['"red"', "number", null],
    ['""', "number", "[]"],
    ['["1"]', "number", "[1]"],
])("makes %s a list of %s", (text, itemType, expected) => {
    const file = readJson(text);
    const list = convertToList(file.root, itemType);
    expect(list && writeJson({ ...file, root: list })).toBe(expected);
});

function readItemType(text: string, textType: "color"): ItemType | undefined {
    const { root } = readJson(text);
    return root.kind === "list" ? getItemType(root, { items: { textType } }) : undefined;
}

function readRootItemType({ root, schema }: JastriDocument): ItemType | undefined {
    return root.kind === "list" ? getItemType(root, schema.rootShape) : undefined;
}

function readItemIds(root: JsonValue): readonly number[] {
    return root.kind === "list" ? root.items.map(({ value }) => value.id) : [];
}

function findSizes({ root }: JastriDocument, index: number): JsonValue {
    const dish = root.kind === "list" ? root.items[index].value : root;
    return dish.kind === "group" ? dish.fields[0].value : dish;
}
