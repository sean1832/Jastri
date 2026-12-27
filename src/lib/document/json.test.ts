import { expect, test } from "vitest";
import { readJson } from "./json";

test("keeps a number exactly as written", () => {
    expect(readJson("1.0").root).toMatchObject({ kind: "number", text: "1.0" });
    expect(readJson("12345678901234567890").root).toMatchObject({ text: "12345678901234567890" });
});

test("keeps fields in file order, even when keys look like numbers", () => {
    expect(readJson('{"b": 1, "2": 2, "1": 3}').root).toMatchObject({
        kind: "group",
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
            { value: { kind: "group", fields: [] } },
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
