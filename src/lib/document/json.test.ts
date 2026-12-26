import { expect, test } from "vitest";
import { readJson } from "./json";

test("keeps a number exactly as written", () => {
    expect(readJson("1.0")).toMatchObject({ kind: "number", text: "1.0" });
    expect(readJson("12345678901234567890")).toMatchObject({ text: "12345678901234567890" });
});

test("keeps fields in file order, even when keys look like numbers", () => {
    expect(readJson('{"b": 1, "2": 2, "1": 3}')).toMatchObject({
        kind: "group",
        fields: [{ key: "b" }, { key: "2" }, { key: "1" }],
    });
});

test("keeps both fields when a key is repeated", () => {
    expect(readJson('{"a": 1, "a": 2}')).toMatchObject({
        fields: [
            { key: "a", value: { text: "1" } },
            { key: "a", value: { text: "2" } },
        ],
    });
});

test("reads every kind of value inside a list", () => {
    expect(readJson('["a", 1, true, false, null, {}, []]')).toMatchObject({
        kind: "list",
        items: [
            { kind: "text", text: "a" },
            { kind: "number", text: "1" },
            { kind: "boolean", isTrue: true },
            { kind: "boolean", isTrue: false },
            { kind: "null" },
            { kind: "group", fields: [] },
            { kind: "list", items: [] },
        ],
    });
});

test("decodes escaped characters", () => {
    expect(readJson('"caf\\u00e9 \\"new\\"\\n"')).toMatchObject({ text: 'caf\u00e9 "new"\n' });
});

test("gives equal values different ids", () => {
    const list = readJson("[1, 1]");
    if (list.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    expect(list.items[0].id).not.toBe(list.items[1].id);
});

test.each([
    ["", "Line 1 must have a value: text in double quotes, a number, true, false, null, { or [."],
    ["{\n  // note\n}", "Line 2 must not have a comment, because saving would remove it."],
    ['{\n  "a": 1\n  "b": 2\n}', "Line 2 must have a comma or } after the value."],
    ["[\n  1,\n]", "Line 2 must not have a comma before ]."],
    ["{a: 1}", "Line 1 must have a key in double quotes."],
    ['{"a" 1}', "Line 1 must have a colon after the key."],
    ['["a\n"]', "Line 1 must close its text with a double quote."],
    ['"C:\\data"', "Line 1 must escape every tab and backslash inside text."],
    ["{} {}", "Line 1 must not have anything after the end of the data."],
    ["[".repeat(501), "Line 1 must be nested at most 500 levels deep."],
])("refuses %j", (text, message) => {
    expect(() => readJson(text)).toThrow(message);
});
