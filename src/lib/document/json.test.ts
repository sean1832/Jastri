import { expect, test } from "vitest";
import { isNumberText, readJson, writeJson } from "./json";
import type { JsonFile } from "./json";
import { buildId } from "./value";
import type { Field, JsonValue } from "./value";

test("keeps a number exactly as written", () => {
    expect(readJson("1.0").root).toMatchObject({ kind: "number", text: "1.0" });
    expect(readJson("12345678901234567890").root).toMatchObject({ text: "12345678901234567890" });
});

test("keeps fields in file order, even when keys look like numbers", () => {
    expect(readJson('{"b": 1, "2": 2, "1": 3}').root).toMatchObject({
        kind: "object",
        fields: [{ key: "b" }, { key: "2" }, { key: "1" }],
    });
});

test("keeps both fields when a key is repeated", () => {
    expect(readJson('{"a": 1, "a": 2}').root).toMatchObject({
        fields: [
            { key: "a", value: { text: "1" } },
            { key: "a", value: { text: "2" } },
        ],
    });
});

test("reads every kind of value inside a list", () => {
    expect(readJson('["a", 1, true, false, null, {}, []]').root).toMatchObject({
        kind: "list",
        items: [
            { value: { kind: "text", text: "a" } },
            { value: { kind: "number", text: "1" } },
            { value: { kind: "boolean", isTrue: true } },
            { value: { kind: "boolean", isTrue: false } },
            { value: { kind: "null" } },
            { value: { kind: "object", fields: [] } },
            { value: { kind: "list", items: [] } },
        ],
    });
});

test("decodes escaped characters and keeps how they were written", () => {
    expect(readJson('"caf\\u00e9"').root).toMatchObject({ text: "caf\u00e9", source: '"caf\\u00e9"' });
});

test("gives equal values different ids", () => {
    const { root } = readJson("[1, 1]");
    if (root.kind !== "list") {
        throw new Error("The root must be a list.");
    }
    expect(root.items[0].value.id).not.toBe(root.items[1].value.id);
});

test("keeps a comment with the field it is above or beside", () => {
    const text = '{ // shop\n  // in dollars\n  "price": 1.0, // with tax\n  "stock": 3\n}';
    expect(readJson(text).root).toMatchObject({
        spacing: { afterOpening: " // shop", beforeClosing: "\n" },
        fields: [
            { key: "price", spacing: { before: "\n  // in dollars\n  ", afterComma: " // with tax" } },
            { key: "stock", spacing: { before: "\n  ", afterComma: "" } },
        ],
    });
});

test("remembers a trailing comma", () => {
    expect(readJson("[1, 2,]").root).toMatchObject({ spacing: { hasTrailingComma: true } });
    expect(readJson("[1, 2]").root).toMatchObject({ spacing: { hasTrailingComma: false } });
});

test("keeps the text above and below the data", () => {
    expect(readJson("// top\n{}\n")).toMatchObject({ before: "// top\n", after: "\n" });
});

test("reads the line ending of the file", () => {
    expect(readJson("{\r\n}").lineEnding).toBe("\r\n");
    expect(readJson("{\n}").lineEnding).toBe("\n");
});

test.each([
    ["", "Line 1 must have a value: text in double quotes, a number, true, false, null, { or [."],
    ['{\n  "a": 1\n  "b": 2\n}', "Line 2 must have a comma or } after the value."],
    ["{a: 1}", "Line 1 must have a key in double quotes."],
    ['{"a" 1}', "Line 1 must have a colon after the key."],
    ['["a\n"]', "Line 1 must close its text with a double quote."],
    ['"C:\\data"', "Line 1 must escape every tab and backslash inside text."],
    ["{\n  /* note\n}", "Line 2 must close its comment with */."],
    ["{} {}", "Line 1 must not have anything after the end of the data."],
    ["[".repeat(501), "Line 1 must be nested at most 500 levels deep."],
])("refuses %j", (text, message) => {
    expect(() => readJson(text)).toThrow(message);
});

test.each([
    ["numbers", "[1.0, 1E+5, -0, 12345678901234567890]"],
    ["escapes", '{"caf\\u00e9": "a\\/b"}'],
    ["repeated keys", '{"a": 1, "a": 2}'],
    ["uneven spacing", '{ "a" :1,\n\n\n      "b":   [1,2 , 3] }\n\n'],
    ["mixed line endings", '{\r\n  "a": 1,\n  "b": 2\r\n}'],
    ["comments", '// top\n{ // shop\n  /* old */ "a": 1, // one\n  // two\n  "b": 2 // last\n  // end\n}\n// bottom'],
    ["trailing commas", '{\n  "a": [1, 2,],\n}'],
    ["empty objects and lists", '{ "a": {}, "b": [ ], "c": {\n  } }'],
])("writes %s exactly as they were read", (_name, text) => {
    expect(writeJson(readJson(text))).toBe(text);
});

test("changes only the edited value", () => {
    const file = readJson('{\n  "price": 1.0, // with tax\n  "stock":3\n}');
    const edited = changeFields(file, ([price, stock]) => [{ ...price, value: buildNumber("2.50") }, stock]);
    expect(writeJson(edited)).toBe('{\n  "price": 2.50, // with tax\n  "stock":3\n}');
});

test("adds a field in the style of the fields beside it", () => {
    const newField: Field = { key: "new", value: buildNumber("3") };
    const lines = readJson('{\n\t"a": 1, // one\n\t"b": 2 // two\n}');
    expect(writeJson(changeFields(lines, (fields) => [...fields, newField]))).toBe(
        '{\n\t"a": 1, // one\n\t"b": 2, // two\n\t"new": 3\n}',
    );
    const oneLine = readJson('{"a":1,"b":2}');
    expect(writeJson(changeFields(oneLine, (fields) => [...fields, newField]))).toBe('{"a":1,"b":2,"new":3}');
});

test("gives new objects and lists the indentation and line ending of the file", () => {
    const file = readJson('{\r\n    "a": 1\r\n}');
    const list: JsonValue = { kind: "list", id: buildId(), items: [{ value: buildNumber("1") }] };
    expect(writeJson(changeFields(file, (fields) => [...fields, { key: "list", value: list }]))).toBe(
        '{\r\n    "a": 1,\r\n    "list": [\r\n        1\r\n    ]\r\n}',
    );
});

test("spreads a new object over several lines when the objects beside it are", () => {
    const file = readJson('[{\n  "a": 1\n}, {\n  "a": 2\n}]');
    if (file.root.kind !== "list") {
        throw new Error("The root must be a list.");
    }
    const newObject: JsonValue = { kind: "object", id: buildId(), fields: [{ key: "a", value: buildNumber("3") }] };
    const root = { ...file.root, items: [...file.root.items, { value: newObject }] };
    expect(writeJson({ ...file, root })).toBe('[{\n  "a": 1\n}, {\n  "a": 2\n}, {\n  "a": 3\n}]');
});

test("opens up an empty object when it gets a field", () => {
    const file = readJson("{}");
    expect(writeJson(changeFields(file, () => [{ key: "a", value: buildNumber("1") }]))).toBe('{\n  "a": 1\n}');
});

test("never lets a moved comment hide data", () => {
    const file = readJson('{"a": 1, // one\n"b": 2, "c": 3}');
    const moved = writeJson(changeFields(file, ([a, b, c]) => [b, a, c]));
    expect(readJson(moved).root).toMatchObject({ fields: [{ key: "b" }, { key: "a" }, { key: "c" }] });
});

function buildNumber(text: string): JsonValue {
    return { kind: "number", id: buildId(), text };
}

function changeFields(file: JsonFile, change: (fields: readonly Field[]) => readonly Field[]): JsonFile {
    if (file.root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    return { ...file, root: { ...file.root, fields: change(file.root.fields) } };
}

test("tells a JSON number from other text", () => {
    const texts = ["0", "-1.50", "1e5", "", "-", "1.", ".5", "007", "1,000", "12 kg"];
    expect(texts.filter((text) => isNumberText(text))).toEqual(["0", "-1.50", "1e5"]);
});
