import { expect, test } from "vitest";
import { buildDocument } from "./document";
import { readJson, writeJson } from "./json";
import { addMissingField, clearField, findMissingFields, isRemembered } from "./missing-fields";
import { buildId } from "./value";
import type { Field, JsonValue, ObjectValue } from "./value";

const DISH = readObject('{ "name": "", "price": 0, "size": {}, "isNew": false }');

test("finds no missing field in an object that has them all, in any order and with extra ones", () => {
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

test("adds missing fields in template order, whichever comes first, with the spacing of the object", () => {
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

test("leaves an object alone that has the field, and one without a place for it", () => {
    const menu = buildDocument(readJson('[{ "name": "Pie" }]'));
    for (const key of ["name", "note"]) {
        expect(addMissingField(menu, readItemId(menu.root), DISH, buildField(key))).toBe(menu);
    }
    expect(addMissingField(menu, menu.root.id, DISH, buildField("price"))).toBe(menu);
});

test("puts a cleared field back where it was, with its comments and blank lines", () => {
    const texts = [
        '{\n  "price": 1, // each\n  "note": "",\n  "name": "Pie"\n}\n',
        '{\n  "name": "Pie",\n\n  // each\n  "price": 1,\n  "note": ""\n}\n',
        '{\n  "name": "Pie",\n\n  "price": 1,\n  "note": ""\n}\n',
        '{\n  "name": "Pie",\n  "price": 1 // each\n}\n',
        '{ "price": 1, "name": "Pie", "note": "" }',
        '{"name": "Pie", "price": 1}',
    ];
    for (const text of texts) {
        const { cleared, filled } = clearAndFill(text);
        expect(JSON.parse(cleared.replaceAll(/\/\/.*/g, ""))).not.toHaveProperty("price");
        expect(filled).toBe(text.replace("1", "7"));
    }
});

test("puts a cleared field back at its place in the template once the field before it is gone", () => {
    const pie = buildDocument(readJson('{ "name": "Pie", "note": "", "price": 1, "isNew": true }'));
    const note = readField(pie.root, "note").value.id;
    const clearing = clearField(pie, readField(pie.root, "price").value.id);
    const without = clearField(clearing?.document ?? pie, note)?.document ?? pie;
    const filled = addMissingField(without, pie.root.id, DISH, buildField("price"), clearing?.clearedField);
    expect(writeJson(filled)).toBe('{ "name": "Pie", "price": 7, "isNew": true }');
});

test("remembers only a field that the template has with the same kind of value, and one of its key", () => {
    const pie = readObject('{ "name": "Pie", "price": "1", "note": "", "isNew": true, "isNew": false }');
    const remembered = pie.fields.filter(({ value }) => isRemembered(pie, DISH, value.id));
    expect(remembered.map(({ key }) => key)).toEqual(["name"]);
});

// clears the price and types another one
function clearAndFill(text: string): { cleared: string; filled: string } {
    const pie = buildDocument(readJson(text));
    const clearing = clearField(pie, readField(pie.root, "price").value.id);
    if (clearing === null) {
        throw new Error("The text must have a price.");
    }
    const { document, clearedField } = clearing;
    const filled = addMissingField(document, pie.root.id, DISH, buildField("price"), clearedField);
    return { cleared: writeJson(document), filled: writeJson(filled) };
}

function readField(root: JsonValue, key: string): Field {
    const field = root.kind === "object" ? root.fields.find((other) => other.key === key) : undefined;
    if (field === undefined) {
        throw new Error(`The object must have the key ${key}.`);
    }
    return field;
}

function findPlaces(text: string): string[] {
    return findMissingFields(readObject(text), DISH).map(({ templateField, index }) => `${templateField.key} ${index}`);
}

function buildField(key: string): Field {
    return { key, value: { kind: "number", id: buildId(), text: "7" } };
}

function readObject(text: string): ObjectValue {
    const { root } = readJson(text);
    if (root.kind !== "object") {
        throw new Error("The text must be an object.");
    }
    return root;
}

function readItemId(root: ReturnType<typeof readJson>["root"]): number {
    if (root.kind !== "list") {
        throw new Error("The root must be a list.");
    }
    return root.items[0].value.id;
}
