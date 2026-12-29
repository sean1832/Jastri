import { expect, test } from "vitest";
import { readJson } from "./json";
import { hashValue } from "./value-hash";

const ITEM = '{"name": "Pie", "price": 9.0, "tags": ["a", null, true]}';

function hashText(text: string): string {
    return hashValue(readJson(text).root);
}

test.each([
    '{\n  "name": "Pie", // the best\n  "price": 9.0,\n  "tags": [ "a", null, true ]\n}',
    '{"tags": ["a", null, true], "price": 9, "name": "Pie"}',
    '{"name": "\\u0050ie", "price": 9.0, "tags": ["a", null, true]}',
])("gives the same hash for the same data written as %s", (text) => {
    expect(hashText(text)).toBe(hashText(ITEM));
});

test.each([
    '{"name": "Pie", "price": 9.5, "tags": ["a", null, true]}',
    '{"name": "Pie", "price": "9", "tags": ["a", null, true]}',
    '{"name": "Pie", "price": 9.0, "tags": [null, "a", true]}',
    '{"title": "Pie", "price": 9.0, "tags": ["a", null, true]}',
])("gives another hash for %s", (text) => {
    expect(hashText(text)).not.toBe(hashText(ITEM));
});

test("writes 14 hex digits", () => {
    for (const text of ['""', "0", "[]", ITEM]) {
        expect(hashText(text)).toMatch(/^[0-9a-f]{14}$/);
    }
});
