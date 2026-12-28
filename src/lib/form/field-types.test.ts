import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { addField } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import { FIELD_TYPES, buildFirstValue, buildTypeSettings, convertValue, getFieldType } from "./field-types";
import type { FieldType } from "./field-types";

test("starts every field type with a value of its kind", () => {
    const document = buildDocument(readJson("{}"));
    const starts = FIELD_TYPES.map(({ type, kind }) => {
        const value = buildFirstValue(type);
        expect(value.kind).toBe(kind);
        return writeJson(addField(document, document.root.id, 0, "a", value)).replace(/\s/g, "");
    });
    expect(starts).toEqual([
        '{"a":""}',
        '{"a":""}',
        '{"a":""}',
        '{"a":""}',
        '{"a":""}',
        '{"a":0}',
        '{"a":false}',
        '{"a":{}}',
        '{"a":[]}',
        '{"a":null}',
    ]);
});

test("starts a choice with its text as the first option", () => {
    const { root } = readJson('"light"');
    expect(buildTypeSettings("choice", root)).toEqual({ textType: "choice", options: ["light"] });
    expect(buildTypeSettings("choice", buildFirstValue("choice"))).toEqual({ textType: "choice" });
    expect(buildTypeSettings("text", root)).toEqual({});
});

test("takes a null with a limit for a cleared number", () => {
    const cleared = readJson("null").root;
    expect(getFieldType(cleared, { maximum: "5" })).toBe("number");
    expect(getFieldType(cleared, { isInteger: true })).toBe("number");
    expect(getFieldType(cleared, {})).toBe("null");
});

test.each<[string, FieldType, string]>([
    ["39", "text", '"39"'],
    ["39", "multiline", '"39"'],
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
    ['{ "a": 1 }', "multiline"],
    ["[1]", "text"],
])("refuses to lose the data of %s as a %s", (text, type) => {
    expect(convertText(text, type)).toBeNull();
});

test("keeps a text exactly as it is between two types of text", () => {
    const { root } = readJson('"caf\\u00e9"');
    expect(convertValue(root, "multiline")).toBe(root);
});

function convertText(text: string, type: FieldType): string | null {
    const file = readJson(text);
    const root = convertValue(file.root, type);
    return root && writeJson({ ...file, root });
}
