import { expect, test } from "vitest";
import { buildDocument } from "./document";
import { readJson, writeJson } from "./json";
import { addMissingField, findMissingFields } from "./missing-fields";
import { buildId } from "./value";
import type { Field, GroupValue } from "./value";

const DISH = readGroup('{ "name": "", "price": 0, "size": {}, "isNew": false }');

test("finds no missing field in a group that has them all, in any order and with extra ones", () => {
    expect(findPlaces('{ "isNew": true, "size": {}, "note": "", "price": 1, "name": "Pie" }')).toEqual([]);
});

test("places a missing field after the one before it in the template, and after its extra fields", () => {
    expect(findPlaces('{ "name": "Pie", "isNew": true }')).toEqual(["price 1", "size 1"]);
    expect(findPlaces('{ "price": 1, "note": "", "name": "Pie" }')).toEqual(["size 2", "isNew 2"]);
    expect(findPlaces('{ "name": "Pie", "cost": 1, "size": {} }')).toEqual(["price 2", "isNew 3"]);
});

test("places a missing first field before the next one, and all of them after extra fields", () => {
    expect(findPlaces('{ "id": 7, "price": 1, "size": {}, "isNew": true }')).toEqual(["name 1"]);
    expect(findPlaces('{ "id": 7 }')).toEqual(["name 1", "price 1", "size 1", "isNew 1"]);
    expect(findPlaces("{}")).toEqual(["name 0", "price 0", "size 0", "isNew 0"]);
});

test("adds missing fields in template order, whichever comes first, with the spacing of the group", () => {
    for (const keys of [
        ["price", "size"],
        ["size", "price"],
    ]) {
        let menu = buildDocument(readJson('[\n  {\n    "name": "Pie",\n    "isNew": true\n  }\n]\n'));
        for (const key of keys) {
            menu = addMissingField(menu, readItemId(menu.root), DISH, buildField(key));
        }
        expect(writeJson(menu)).toBe(
            '[\n  {\n    "name": "Pie",\n    "price": 7,\n    "size": 7,\n    "isNew": true\n  }\n]\n',
        );
    }
});

test("leaves a group alone that has the field, and one without a place for it", () => {
    const menu = buildDocument(readJson('[{ "name": "Pie" }]'));
    for (const key of ["name", "note"]) {
        expect(addMissingField(menu, readItemId(menu.root), DISH, buildField(key))).toBe(menu);
    }
    expect(addMissingField(menu, menu.root.id, DISH, buildField("price"))).toBe(menu);
});

function findPlaces(text: string): string[] {
    return findMissingFields(readGroup(text), DISH).map(({ templateField, index }) => `${templateField.key} ${index}`);
}

function buildField(key: string): Field {
    return { key, value: { kind: "number", id: buildId(), text: "7" } };
}

function readGroup(text: string): GroupValue {
    const { root } = readJson(text);
    if (root.kind !== "group") {
        throw new Error("The text must be a group.");
    }
    return root;
}

function readItemId(root: ReturnType<typeof readJson>["root"]): number {
    if (root.kind !== "list") {
        throw new Error("The root must be a list.");
    }
    return root.items[0].value.id;
}
