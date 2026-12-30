import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings } from "./edits";
import { readJson } from "./json";
import { buildSavedSchema, resolveSavedSchema } from "./saved-schema";
import { readSchema, writeSchema } from "./schema";
import type { SavedSchema } from "./schema";
import type { Settings } from "./shape";
import type { JsonValue } from "./value";

const COLOR: Settings = { textType: "color" };
const LIMIT: Settings = { maximum: "5" };

// "#fff" is a color, 3 has a max
function saveTags(): SavedSchema {
    const document = buildDocument(readJson('{"tags": ["#fff", "b", 3]}'));
    const colored = changeSettings(document, findAt(document.root, "tags", 0).id, COLOR);
    return buildSavedSchema(changeSettings(colored, findAt(document.root, "tags", 2).id, LIMIT));
}

test("names an item by its path, and reads it back from a schema file", () => {
    const saved = saveTags();
    expect(saved.items).toMatchObject([
        { path: "/tags/0", shape: COLOR },
        { path: "/tags/2", shape: LIMIT },
    ]);
    const text = writeSchema(saved);
    expect(text).toContain('"x-path": "/tags/0"');
    expect(readSchema(text).items).toMatchObject(saved.items);
    expect(writeSchema(readSchema(text))).toBe(text);
});

test.each<[string, string, unknown[], string[]]>([
    ["other spacing", '{ "tags": [ "#fff",\n "b", 3.0 ] }', ["#fff", 3], []],
    ["another order", '{"tags": [3, "a", "#fff", "b"]}', [3, "#fff"], []],
    ["a changed item", '{"tags": ["#000", "b", 3]}', [3], ["tags"]],
    ["a removed item", '{"tags": ["#fff", "b"]}', ["#fff"], ["tags"]],
    ["equal items that moved", '{"tags": [3, "#fff", "#fff"]}', [3], ["tags"]],
    ["an equal item after it", '{"tags": ["#fff", "#fff", 3]}', ["#fff", 3], []],
    ["another key", '{"labels": ["#fff", "b", 3]}', [], ["tags"]],
    ["something else at the key", '{"tags": "none"}', [], ["tags"]],
])("matches the settings after %s", (_, text, expected, resetKeys) => {
    const { root } = readJson(text);
    const resolved = resolveSavedSchema(root, saveTags());
    expect(findValuesWithSettings(root, resolved.schema.itemShapes)).toEqual(expected);
    expect(resolved.resetKeys).toEqual(resetKeys);
});

test("finds an item in the list of another item, when that item moved", () => {
    const document = buildDocument(readJson('[{"tags": ["#fff", 1]}, {"tags": ["b", 2]}]'));
    const tags = findAt(document.root, 0, "tags", 0);
    const saved = buildSavedSchema(changeSettings(document, tags.id, COLOR));
    const { root } = readJson('[{"tags": ["b", 2]}, {"tags": ["#fff", 1]}]');
    const { schema, resetKeys } = resolveSavedSchema(root, saved);
    expect([...schema.itemShapes.keys()]).toEqual([findAt(root, 1, "tags", 0).id]);
    expect(resetKeys).toEqual([]);
});

test("names a list without a key by an empty key", () => {
    const document = buildDocument(readJson('["#fff", 1]'));
    const saved = buildSavedSchema(changeSettings(document, findAt(document.root, 0).id, COLOR));
    expect(resolveSavedSchema(readJson("[1]").root, saved).resetKeys).toEqual([""]);
});

test("keeps items that it cannot read, such as those of a newer version", () => {
    const text = '{ "x-items": [{ "x-path": 5 }] }';
    expect(readSchema(text).items).toEqual([]);
    expect(writeSchema(readSchema(text))).toContain('"x-path": 5');
});

function findAt(root: JsonValue, ...steps: (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const next =
            value.kind === "list"
                ? value.items[Number(step)]
                : value.kind === "object" && value.fields.find(({ key }) => key === step);
        if (!next) {
            throw new Error(`The value must have ${step}.`);
        }
        value = next.value;
    }
    return value;
}

// in file order
function findValuesWithSettings(value: JsonValue, itemShapes: JastriDocument["schema"]["itemShapes"]): unknown[] {
    const list = value.kind === "object" ? value.fields[0].value : value;
    const items = list.kind === "list" ? list.items : [];
    return items
        .filter(({ value: item }) => itemShapes.has(item.id))
        .map(({ value: item }) => (item.kind === "text" ? item.text : item.kind === "number" && Number(item.text)));
}
