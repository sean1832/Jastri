import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { addField, changeSettings, resolveShape } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import {
    FIELD_TYPES,
    buildFirstValue,
    buildTypeSettings,
    convertValue,
    getFieldType,
    isCleared,
    setFieldType,
} from "./field-types";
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

test("takes an emptied box for a cleared value, but not for a Text or a Multiline", () => {
    const [emptyText, nothing] = [readJson('""').root, readJson("null").root];
    const texts: FieldType[] = ["dateTime", "color", "url", "filePath", "choice", "identifier"];
    expect(texts.every((type) => isCleared(emptyText, type))).toBe(true);
    expect(isCleared(nothing, "number")).toBe(true);
    expect(isCleared(emptyText, "text") || isCleared(emptyText, "multiline")).toBe(false);
    expect(isCleared(readJson("0").root, "number")).toBe(false);
});

test("takes the style of an ID from the first text that is one, and drops it with another type", () => {
    const document = buildDocument(readJson('"01ARZ3NDEKTSV4RRFFQ69G5FAV"'));
    const { id } = document.root;
    const ulid = setFieldType(document, id, "identifier");
    expect(resolveShape(ulid, id)).toMatchObject({ textType: "identifier", identifierFormat: "ulid" });
    expect(ulid.root).toBe(document.root);
    expect(resolveShape(setFieldType(ulid, id, "text"), id).identifierFormat).toBeUndefined();

    const values = ['"x"', '"0b9d3c5e7a417f269c8d2e6f1a3b5c70"', '"V1StGXR8_Z5jdHi6B-myT"'];
    const settings = buildTypeSettings(
        "identifier",
        values.map((text) => readJson(text).root),
    );
    expect(settings).toMatchObject({ identifierFormat: "uuidV7", isCompact: true });
});

test("takes the style of a file path from the first text that is filled in", () => {
    const values = ['""', '"D:\\\\site\\\\cup.png"', '"images/cup.png"'].map((text) => readJson(text).root);
    expect(buildTypeSettings("filePath", values)).toMatchObject({ textType: "filePath", isFullPath: true });
    expect(buildTypeSettings("filePath", values.slice(2)).isFullPath).toBeUndefined();
    expect(buildTypeSettings("url", values).isFullPath).toBeUndefined();
});

test("starts a choice with its text as the first option, and drops the options with another type", () => {
    const document = buildDocument(readJson('"light"'));
    const choice = setFieldType(document, document.root.id, "choice");
    expect(choice.schema.rootShape).toEqual({ textType: "choice", options: ["light"] });
    expect(setFieldType(choice, document.root.id, "color").schema.rootShape).toEqual({ textType: "color" });
    expect(setFieldType(document, document.root.id, "text")).toBe(document);
});

test("starts a choice in a list with the texts of every item", () => {
    const { document, ids } = readList('["red", "", null, "blue", "red"]');
    const choice = setFieldType(document, ids[3], "choice");
    expect(choice.schema.rootShape.items).toEqual({ textType: "choice", options: ["red", "blue"] });
});

test("keeps the options and the type of a list when another item takes the same type or holds no text", () => {
    const { document, ids } = readList('["red", "blue", null]');
    const choice = changeSettings(document, ids[0], { textType: "choice", options: ["red"] });
    expect(setFieldType(choice, ids[1], "choice")).toBe(choice);
    expect(setFieldType(choice, ids[2], "null")).toBe(choice);
});

test("starts a choice in a mixed list with its own text alone", () => {
    const { document, ids } = readList('["red", 5, "blue"]');
    const choice = setFieldType(document, ids[2], "choice");
    expect(choice.schema.itemShapes).toEqual(new Map([[ids[2], { textType: "choice", options: ["blue"] }]]));
    expect(choice.schema.rootShape).toEqual({ itemKind: "mixed" });
});

test("takes a null with a limit for a cleared number", () => {
    const cleared = readJson("null").root;
    expect(getFieldType(cleared, { maximum: "5" })).toBe("number");
    expect(getFieldType(cleared, { isInteger: true })).toBe("number");
    expect(getFieldType(cleared, { formula: "if(isMember, 20)" })).toBe("number");
    expect(getFieldType(cleared, { formula: "if(isMember, total > 20)" })).toBe("boolean");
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
    ["null", "object", "{}"],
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
    ['"red"', "object"],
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

function readList(text: string): { document: JastriDocument; ids: readonly number[] } {
    const document = buildDocument(readJson(text));
    const items = document.root.kind === "list" ? document.root.items : [];
    return { document, ids: items.map(({ value }) => value.id) };
}

function convertText(text: string, type: FieldType): string | null {
    const file = readJson(text);
    const root = convertValue(file.root, type);
    return root && writeJson({ ...file, root });
}
