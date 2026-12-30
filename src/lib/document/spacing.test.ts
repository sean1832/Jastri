import { expect, test } from "vitest";
import { buildDocument } from "./document";
import { addField } from "./edits";
import { findValueRanges, readJson, writeJson } from "./json";
import { applyIndentation, hasComments, isOnOneLine, minify } from "./spacing";
import { buildId } from "./value";

const TEXT = `// ports
{
  "name": "web", // public
  /*
   * Open ports.
   */
  "ports": [80, 443],

  "nested": {
    "list": [{
      "a": 1.0
    }],
    // last
  }
}
`;

function indent(text: string, indentation: string): string {
    return writeJson(applyIndentation(readJson(text), indentation));
}

function minifyText(text: string): string {
    return writeJson(minify(readJson(text)));
}

test("changes only the space at the start of the lines", () => {
    expect(indent(TEXT, "    ")).toBe(`// ports
{
    "name": "web", // public
    /*
     * Open ports.
     */
    "ports": [80, 443],

    "nested": {
        "list": [{
            "a": 1.0
        }],
        // last
    }
}
`);
    expect(indent(indent(TEXT, "    "), "  ")).toBe(TEXT);
});

test("keeps the line breaks without any indentation", () => {
    const text = indent(TEXT, "");
    expect(text).toBe(TEXT.replace(/^ +(?=["\]}/])/gm, "").replace(/^ {3}\*/gm, " *"));
    expect(readJson(text).indentation).toBe("");
    expect(indent(text, "  ")).toBe(TEXT);
});

test("turns tabs into spaces, and keeps Windows line endings", () => {
    expect(indent('{\r\n\t"a": [\r\n\t\t1\r\n\t]\r\n}\r\n', "  ")).toBe('{\r\n  "a": [\r\n    1\r\n  ]\r\n}\r\n');
});

test("indents a value that starts below its key, and removes the spaces of an empty line", () => {
    expect(indent('{\n  "a":\n    1,\n  \n  "b": 2\n}', "    ")).toBe('{\n    "a":\n    1,\n\n    "b": 2\n}');
});

test("gives every entry of a file on one line a line of its own", () => {
    expect(indent('{"a":[1,2],"b":{ },"c":{"d":null}}\n', "  ")).toBe(
        '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {},\n  "c": {\n    "d": null\n  }\n}\n',
    );
});

test("keeps the comments of a file on one line", () => {
    const text = indent('{/* a */ "a" /* b */ : 1 /* c */, "b": 2 /* d */ }', "  ");
    expect(text).toBe('{\n  /* a */ "a" /* b */ : 1 /* c */,\n  "b": 2 /* d */\n}');
});

test("lays out new entries with the new indentation", () => {
    const document = buildDocument(readJson('{\n  "a": 1\n}'));
    const added = addField(document, document.root.id, 1, "b", { kind: "null", id: buildId() });
    expect(writeJson(applyIndentation(added, "    "))).toBe('{\n    "a": 1,\n    "b": null\n}');
});

test("gives the same file when nothing changes", () => {
    const file = readJson(TEXT);
    expect(applyIndentation(file, "  ")).toBe(file);
    const minified = readJson('{"a":[1,{}]}\n');
    expect(minify(minified)).toBe(minified);
});

test("remembers the indentation of an empty file for later fields", () => {
    expect(applyIndentation(readJson("{}"), "    ").indentation).toBe("    ");
});

test("minifies to one line without comments, spaces, or trailing commas", () => {
    expect(minifyText(TEXT)).toBe('{"name":"web","ports":[80,443],"nested":{"list":[{"a":1.0}]}}\n');
    expect(minifyText("[ 1 , 2 , ] // end")).toBe("[1,2]");
});

test("keeps slashes, escapes, and numbers in the values as written", () => {
    expect(minifyText('{ "a // b": "\\u00e9 /* c */", "d": 1.50 }')).toBe('{"a // b":"\\u00e9 /* c */","d":1.50}');
});

test("keeps the ids of all values", () => {
    const file = readJson(TEXT);
    const ids = findValueRanges(file).map(({ valueId }) => valueId);
    const minified = minify(file);
    expect(findValueRanges(minified).map(({ valueId }) => valueId)).toEqual(ids);
    expect(findValueRanges(applyIndentation(minified, "")).map(({ valueId }) => valueId)).toEqual(ids);
});

test.each([
    ["// a\n1", true],
    ["1 /* a */", true],
    ['{"a" /* b */: 1}', true],
    ["[[1, // a\n2]]", true],
    ["[ /* a */ ]", true],
    ['{"a": "// b"}', false],
])("tells whether %j has comments", (text, isExpected) => {
    expect(hasComments(readJson(text))).toBe(isExpected);
});

test("tells a file on one line from an empty one", () => {
    expect(isOnOneLine(readJson("[1, [2]]\n"))).toBe(true);
    expect(isOnOneLine(readJson("[1, [\n2]]"))).toBe(false);
    expect(isOnOneLine(readJson("[]"))).toBe(false);
});
