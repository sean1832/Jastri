import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { expect, test } from "vitest";
import { jsonLanguage } from "./json-language";

const NAMES = tagHighlighter([
    { tag: tags.propertyName, class: "key" },
    { tag: tags.string, class: "text" },
    { tag: tags.number, class: "number" },
    { tag: tags.bool, class: "boolean" },
    { tag: tags.null, class: "null" },
    { tag: tags.comment, class: "comment" },
]);

/** Every colored part of a text, as its kind and its characters. */
function findColors(text: string): string[] {
    const parts: string[] = [];
    highlightTree(jsonLanguage.parser.parse(text), NAMES, (from, to, name) => {
        parts.push(`${name} ${text.slice(from, to)}`);
    });
    return parts;
}

test("tells keys, texts, numbers, booleans, and null apart", () => {
    expect(findColors('{ "a": "b", "c": -1.5e+3, "d": [true, false, null] }')).toEqual([
        'key "a"',
        'text "b"',
        'key "c"',
        "number -1.5e+3",
        'key "d"',
        "boolean true",
        "boolean false",
        "null null",
    ]);
});

test("finds a key with a comment or spaces before its colon", () => {
    expect(findColors('{ "a"  /* note */ : 1 }')).toEqual(['key "a"', "comment /* note */", "number 1"]);
});

test("keeps quotes, colons, and comment signs inside a text", () => {
    expect(findColors('["a \\" : // b", "/* c */"]')).toEqual(['text "a \\" : // b"', 'text "/* c */"']);
});

test("colors line comments and block comments over several lines", () => {
    expect(findColors('// one\n/* two\n"three": 3 */ 4')).toEqual([
        "comment // one",
        "comment /* two",
        'comment "three": 3 */',
        "number 4",
    ]);
});

test("ends a text without a closing quote at the end of its line", () => {
    expect(findColors('["a\n1]')).toEqual(['text "a', "number 1"]);
});

test("leaves other words plain", () => {
    expect(findColors("[nothing, truely]")).toEqual([]);
});
