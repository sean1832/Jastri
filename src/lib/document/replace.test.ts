import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings, resolveShape } from "./edits";
import { readJson, writeJson } from "./json";
import { replaceInResults } from "./replace";
import type { Replacement } from "./replace";
import { findSearchResults } from "./search";
import type { SearchQuery } from "./search";
import type { Settings } from "./shape";
import type { Entry, JsonValue } from "./value";

const ANY_MATCH = { isCaseSensitive: false, isWholeWord: false, scope: "all" } as const;
const DATE = { textType: "dateTime" } as const;

test("replaces the searched text in keys and values, and leaves the layout alone", () => {
    const shop = '{\n  // port of the shop\n  "port": 80, // open\n  "note": "port or Port"\n}\n';
    expect(replaceAll(shop, "port", "gate")).toEqual({
        text: '{\n  // port of the shop\n  "gate": 80, // open\n  "note": "gate or gate"\n}\n',
        counts: [2, 0, 0],
    });
});

test("replaces only what the search finds", () => {
    const json = '{"port": "port", "ports": "Port"}';
    expect(replaceAll(json, "port", "gate", { scope: "keys" }).text).toBe('{"gate": "port", "gates": "Port"}');
    expect(replaceAll(json, "port", "gate", { scope: "values" }).text).toBe('{"port": "gate", "ports": "gate"}');
    expect(replaceAll(json, "port", "gate", { isWholeWord: true }).text).toBe('{"gate": "gate", "ports": "gate"}');
    expect(replaceAll(json, "port", "gate", { isCaseSensitive: true }).text).toBe('{"gate": "gate", "gates": "Port"}');
});

test("changes one result when it gets only that one", () => {
    const document = readDocument('["port", {"port": "port"}]');
    const query = { ...ANY_MATCH, text: "port" };
    const [, second] = findSearchResults(document.root, query);
    const { document: replaced, replacedCount } = replaceInResults(document, query, [second], "gate");
    expect(writeJson(replaced)).toBe('["port", {"gate": "gate"}]');
    expect(replacedCount).toBe(1); // one row, even with a new key and a new value
});

test("replaces in a file that holds a single value", () => {
    expect(replaceAll('"port"', "port", "gate").text).toBe('"gate"');
});

test("changes numbers and booleans only to the same type, and null never", () => {
    const json = '{"a": 1.50, "b": true, "c": null, "d": "true 1"}';
    expect(replaceAll(json, "1.5", "2.5").text).toBe('{"a": 2.50, "b": true, "c": null, "d": "true 1"}');
    expect(replaceAll(json, "1", "x")).toEqual({ text: json.replace("true 1", "true x"), counts: [1, 0, 1] });
    expect(replaceAll(json, "true", "false").text).toBe('{"a": 1.50, "b": false, "c": null, "d": "false 1"}');
    expect(replaceAll(json, "tru", "blu")).toEqual({ text: json.replace("true 1", "blue 1"), counts: [1, 0, 1] });
    expect(replaceAll(json, "null", "none")).toEqual({ text: json, counts: [0, 0, 1] });
});

test("keeps a key when the new one is taken or blank", () => {
    expect(replaceAll('{"port": 1, "gate": 2}', "port", "gate")).toEqual({
        text: '{"port": 1, "gate": 2}',
        counts: [0, 1, 0],
    });
    expect(replaceAll('{"port": 1, "Port": 2}', "port", "gate")).toEqual({
        text: '{"gate": 1, "Port": 2}',
        counts: [1, 1, 0],
    });
    expect(replaceAll('{"port": "a port"}', "port", "")).toEqual({ text: '{"port": "a "}', counts: [1, 1, 0] });
});

test("gives the same document when nothing changes", () => {
    const document = readDocument('{"port": 1, "gate": 2}');
    const query = { ...ANY_MATCH, text: "port" };
    const results = findSearchResults(document.root, query);
    expect(replaceInResults(document, query, results, "gate").document).toBe(document);
    expect(replaceInResults(document, query, results, "port").document).toBe(document);
});

// ============ settings ============

test("moves the settings that all items of a list share", () => {
    const shop = withSettings('[{"price": 1}, {"price": 2}, {"price": 3}]', [0, "price"], { minimum: "1" });
    const replaced = replaceKeys(shop, "price", "cost").document;
    expect(findSettings(replaced, [0, "cost"])).toEqual({ minimum: "1" });
    expect(findSettings(replaced, [2, "cost"])).toEqual({ minimum: "1" });
    expect(replaced.schema.rootShape.items?.fields).toEqual(new Map([["cost", { minimum: "1" }]]));
});

test("keeps the shared settings when the results are replaced one after another", () => {
    let shop = withSettings('[{"price": 1}, {"price": 2}]', [0, "price"], { minimum: "1" });
    const query = { ...ANY_MATCH, text: "price" };
    shop = replaceInResults(shop, query, findSearchResults(shop.root, query).slice(0, 1), "cost").document;
    expect(findSettings(shop, [0, "cost"])).toEqual({ minimum: "1" });
    expect(findSettings(shop, [1, "price"])).toEqual({ minimum: "1" });
    shop = replaceKeys(shop, "price", "cost").document;
    expect(shop.schema.rootShape.items?.fields).toEqual(new Map([["cost", { minimum: "1" }]]));
});

test("moves the settings of a renamed group with those of renamed fields in it", () => {
    const text = '{"port_box": {"port": "a", "day": "b"}, "note": "c"}';
    const port = withSettings(text, ["port_box", "port"], DATE);
    const dated = changeSettings(port, findValueAt(port.root, ["note"]).id, DATE);
    const replaced = replaceKeys(dated, "port", "gate").document;
    expect(writeJson(replaced)).toBe('{"gate_box": {"gate": "a", "day": "b"}, "note": "c"}');
    expect(replaced.schema.rootShape.fields).toEqual(
        new Map<string, unknown>([
            ["gate_box", { fields: new Map([["gate", DATE]]) }],
            ["note", DATE],
        ]),
    );
});

test("leaves the settings of fields that had the new key before", () => {
    const prices = withSettings('[{"price": 1}, {"cost": 2}]', [0, "price"], { minimum: "1" });
    const both = changeSettings(prices, findValueAt(prices.root, [1, "cost"]).id, { minimum: "5" });
    const replaced = replaceKeys(both, "price", "cost").document;
    expect(findSettings(replaced, [0, "cost"])).toEqual({ minimum: "5" });
    expect(findSettings(replaceKeys(prices, "price", "cost").document, [1, "cost"])).toEqual({}); // had none
});

test("moves the settings of an item of a mixed list", () => {
    const mixed = withSettings('["a", {"port": "b"}, {"port": "c"}]', [1, "port"], DATE);
    const replaced = replaceKeys(mixed, "port", "gate").document;
    expect(findSettings(replaced, [1, "gate"])).toEqual(DATE);
    expect(findSettings(replaced, [2, "gate"])).toEqual({});
});

// ============ helpers ============

// new text of the file, and the counts of replaced results, skipped keys, and skipped values
function replaceAll(
    json: string,
    text: string,
    newText: string,
    options: Partial<SearchQuery> = {},
): { text: string; counts: number[] } {
    const document = readDocument(json);
    const query = { ...ANY_MATCH, text, ...options };
    const replacement = replaceInResults(document, query, findSearchResults(document.root, query), newText);
    const { replacedCount, skippedKeyCount, skippedValueCount } = replacement;
    return { text: writeJson(replacement.document), counts: [replacedCount, skippedKeyCount, skippedValueCount] };
}

function replaceKeys(document: JastriDocument, text: string, newText: string): Replacement {
    const query = { ...ANY_MATCH, text, scope: "keys" } as const;
    return replaceInResults(document, query, findSearchResults(document.root, query), newText);
}

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

function withSettings(text: string, steps: readonly (string | number)[], settings: Settings): JastriDocument {
    const document = readDocument(text);
    return changeSettings(document, findValueAt(document.root, steps).id, settings);
}

function findSettings(document: JastriDocument, steps: readonly (string | number)[]): Settings {
    return resolveShape(document, findValueAt(document.root, steps).id);
}

function findValueAt(root: JsonValue, steps: readonly (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const entries: readonly Entry[] =
            value.kind === "group" ? value.fields : value.kind === "list" ? value.items : [];
        const entry = entries.find((other, index) => ("key" in other ? other.key === step : index === step));
        if (entry === undefined) {
            throw new Error(`There must be a value at ${step}.`);
        }
        value = entry.value;
    }
    return value;
}
