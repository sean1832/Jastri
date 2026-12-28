import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { addField } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import { FIELD_TYPES, buildFirstValue, convertValue } from "./field-types";
import type { FieldType } from "./field-types";

test("starts every field type with a value of its own kind", () => {
    const document = buildDocument(readJson("{}"));
    const starts = FIELD_TYPES.map(({ type }) => {
        const value = buildFirstValue(type);
        expect(value.kind).toBe(type);
        return writeJson(addField(document, document.root.id, 0, "a", value)).replace(/\s/g, "");
    });
    expect(starts).toEqual(['{"a":""}', '{"a":0}', '{"a":false}', '{"a":{}}', '{"a":[]}', '{"a":null}']);
});

test.each<[string, FieldType, string]>([
    ["39", "text", '"39"'],
    ["true", "text", '"true"'],
    ['" 1.50 "', "number", "1.50"],
    ['"false"', "boolean", "false"],
    ['"red"', "list", '[\n  "red"\n]'],
    ["0", "list", "[\n  0\n]"],
    ['""', "number", "0"],
    ['""', "list", "[]"],
    ["0", "boolean", "false"],
    ["null", "group", "{}"],
    ["{}", "list", "[]"],
    ['{ "a": 1 }', "list", '[\n  { "a": 1 }\n]'],
    ["[]", "null", "null"],
])("converts %s to a %s", (text, type, expected) => {
    expect(convertText(text, type)).toBe(expected);
});

test.each<[string, FieldType]>([
    ['"red"', "number"],
    ['"yes"', "boolean"],
    ["1", "boolean"],
    ["true", "null"],
    ['"red"', "group"],
    ['{ "a": 1 }', "text"],
    ["[1]", "text"],
])("refuses to lose the data of %s as a %s", (text, type) => {
    expect(convertText(text, type)).toBeNull();
});

function convertText(text: string, type: FieldType): string | null {
    const file = readJson(text);
    const root = convertValue(file.root, type);
    return root && writeJson({ ...file, root });
}
