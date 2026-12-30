import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readEditedText } from "./edited-text";
import { changeSettings, resolveShape } from "./edits";
import { JsonError, readJson, writeJson } from "./json";
import { makeTemplate } from "./template-edits";
import type { Entry, JsonValue } from "./value";

const SHOP = '{\n  // in dollars\n  "price": 1.0, // with tax\n  "size": { "width": 2 },\n  "tags": ["a", "b"]\n}\n';
const DATE = { textType: "dateTime" } as const;

test("writes exactly the text that was typed", () => {
    const shop = readDocument(SHOP);
    const texts = [
        SHOP.replace("1.0", "1.00"),
        SHOP.replace("in dollars", "in euros"),
        SHOP.replace('"width": 2', '"width"  :2,'),
        `// shop\n${SHOP}// end`,
        SHOP.replaceAll("\n", "\r\n"),
        '{"tags": ["b", "a"], "price": 1.0}',
        "[1]",
    ];
    for (const text of texts) {
        expect(writeJson(readEditedText(shop, text))).toBe(text);
    }
});

test("gives the same document for the same text", () => {
    const shop = readDocument(SHOP);
    expect(readEditedText(shop, SHOP)).toBe(shop);
});

test("refuses text that is not JSON", () => {
    expect(() => readEditedText(readDocument(SHOP), '{ "price": ')).toThrow(JsonError);
});

test("keeps the record of every value that did not change", () => {
    const shop = readDocument(SHOP);
    const edited = readEditedText(shop, SHOP.replace("1.0", "5"));
    expect(findValueAt(edited, ["price"])).toEqual({ ...findValueAt(shop, ["price"]), text: "5" });
    expect(findValueAt(edited, ["size"])).toBe(findValueAt(shop, ["size"]));
    expect(findValueAt(edited, ["tags"])).toBe(findValueAt(shop, ["tags"]));
    expect(edited.root.id).toBe(shop.root.id);
});

test("keeps every id when only the layout changes", () => {
    const shop = readDocument(SHOP);
    const compact = readEditedText(shop, '{"price":1.0,"size":{"width":2},"tags":["a","b"]}');
    for (const steps of [[], ["price"], ["size"], ["size", "width"], ["tags"], ["tags", 0], ["tags", 1]]) {
        expect(findValueAt(compact, steps).id).toBe(findValueAt(shop, steps).id);
    }
});

test("gives a value of another type a new id", () => {
    const shop = readDocument(SHOP);
    const edited = readEditedText(shop, SHOP.replace("1.0", '"free"'));
    expect(findValueAt(edited, ["price"]).id).not.toBe(findValueAt(shop, ["price"]).id);
});

test("finds a field again wherever it moved in its object", () => {
    const shop = readDocument('{"a": 1, "b": {"c": 2}, "a": 3}');
    const edited = readEditedText(shop, '{"b": {"c": 2}, "a": 1, "new": 0, "a": 3}');
    expect(findIds(edited)).toEqual([findIds(shop)[1], findIds(shop)[0], expect.any(Number), findIds(shop)[2]]);
});

test("finds items again when one is added, removed, or moved", () => {
    const list = readDocument('[{"n": 1}, {"n": 2}, {"n": 3}, {"n": 4}]');
    const [first, second, third, fourth] = findIds(list);
    expect(findIds(readEditedText(list, '[{"n": 1}, {"n": 3}, {"n": 4}]'))).toEqual([first, third, fourth]);
    expect(findIds(readEditedText(list, '[{"n": 1}, {"n": 4}, {"n": 3}, {"n": 2}]'))).toEqual([
        first,
        fourth,
        third,
        second,
    ]);
    const added = findIds(readEditedText(list, '[{"n": 1}, {"n": 9}, {"n": 2}, {"n": 3}, {"n": 4}]'));
    expect(added).toEqual([first, expect.any(Number), second, third, fourth]);
    expect(new Set(added).size).toBe(5);
    expect(findIds(readEditedText(list, '[{"n": 1}, {"n": 22}, {"n": 3}, {"n": 4}]'))).toEqual(findIds(list));
});

// ============ settings ============

test("moves the settings with a renamed key", () => {
    const shop = withSettings(SHOP, ["price"], { minimum: "1" });
    const edited = readEditedText(shop, SHOP.replace("price", "cost"));
    expect(findValueAt(edited, ["cost"]).id).toBe(findValueAt(shop, ["price"]).id);
    expect(edited.schema.rootShape.fields).toEqual(new Map([["cost", { minimum: "1" }]]));
});

test("tells apart several keys that are renamed at once, also beside a new field", () => {
    const ports = withSettings('{"port_a": 1, "port_b": 2, "end": 3}', ["port_a"], { minimum: "1" });
    const both = changeSettings(ports, findValueAt(ports, ["port_b"]).id, { minimum: "2" });
    const edited = readEditedText(both, '{"gate_a": 1, "gate_b": 2, "end": 3, "new": 4}');
    expect(edited.schema.rootShape.fields).toEqual(
        new Map([
            ["gate_a", { minimum: "1" }],
            ["gate_b", { minimum: "2" }],
        ]),
    );
});

test("keeps the settings of a field that is cut and pasted again", () => {
    const shop = withSettings(SHOP, ["price"], { minimum: "1" });
    const cut = readEditedText(shop, SHOP.replace('  "price": 1.0, // with tax\n', ""));
    const pasted = readEditedText(cut, SHOP);
    expect(resolveShape(pasted, findValueAt(pasted, ["price"]).id)).toEqual({ minimum: "1" });
});

test("moves the settings of an item of a mixed list with it", () => {
    const mixed = withSettings('["a", 1, "b"]', [0], DATE);
    const moved = readEditedText(mixed, '["b", 1, "a"]');
    expect(resolveShape(moved, findValueAt(moved, [2]).id)).toEqual(DATE);
    expect(resolveShape(moved, findValueAt(moved, [0]).id)).toEqual({});
    expect(readEditedText(mixed, "[1]").schema.itemShapes.size).toBe(0);
});

test("takes nothing from a key that is only passed while typing", () => {
    const text = '[{"day": "a"}, {"star": "b"}]';
    const dated = withSettings(text, [0, "day"], DATE);
    const both = changeSettings(dated, findValueAt(dated, [1, "star"]).id, { textType: "color" });
    let typed = both;
    for (const key of ["da", "s", "star", "start"]) {
        typed = readEditedText(typed, text.replace("day", key), both);
    }
    expect(typed.schema.rootShape.items?.fields).toEqual(
        new Map<string, unknown>([
            ["star", { textType: "color" }],
            ["start", DATE],
        ]),
    );
    expect(readEditedText(typed, text, both).schema).toBe(both.schema);
});

test("tells a key that is typed from the same key of another field", () => {
    const text = '{"a": null, "b": null, "c": null}';
    const object = readDocument(text);
    const [first, second, third] = findIds(object);
    expect(findIds(readEditedText(object, text.replace('"a"', '"b"')))).toEqual([first, second, third]);
    expect(findIds(readEditedText(object, text.replace('"c"', '"b"')))).toEqual([first, second, third]);
    expect(findIds(readEditedText(object, text.replace('"b"', '"a"')))).toEqual([first, second, third]);
});

test("renames the field of a template with its last copy", () => {
    const text = '[{"price": 1}, {"price": 2}]';
    const list = readDocument(text);
    const menu = makeTemplate(list, findValueAt(list, [0]).id, "Dish");
    const first = readEditedText(menu, '[{"cost": 1}, {"price": 2}]');
    expect(first.schema.templates[0].value).toMatchObject({ fields: [{ key: "price" }] });
    const both = readEditedText(first, '[{"cost": 1}, {"cost": 2}]');
    expect(both.schema.templates[0].value).toMatchObject({ fields: [{ key: "cost" }] });
});

// ============ helpers ============

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

function withSettings(
    text: string,
    steps: readonly (string | number)[],
    settings: Parameters<typeof changeSettings>[2],
): JastriDocument {
    const document = readDocument(text);
    return changeSettings(document, findValueAt(document, steps).id, settings);
}

// of the fields or items of the root
function findIds({ root }: JastriDocument): readonly number[] {
    return getEntries(root).map(({ value }) => value.id);
}

function findValueAt({ root }: JastriDocument, steps: readonly (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const entry = getEntries(value).find((other, index) => ("key" in other ? other.key === step : index === step));
        if (entry === undefined) {
            throw new Error(`There must be a value at ${step}.`);
        }
        value = entry.value;
    }
    return value;
}

function getEntries(value: JsonValue): readonly Entry[] {
    if (value.kind === "object") {
        return value.fields;
    }
    return value.kind === "list" ? value.items : [];
}
