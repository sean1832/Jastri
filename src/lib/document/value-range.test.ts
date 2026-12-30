import { expect, test } from "vitest";
import { findValueRanges, readJson, writeJson } from "./json";
import type { JsonFile } from "./json";
import type { JsonValue } from "./value";
import { minify } from "./spacing";
import { findSameOffset, findValueAt } from "./value-range";

const TEXT = `// ports
{
  "name": "web", // public
  "ports": [80, 443],
  "nested": [[1], {}]
}
`;

// text of every field and item, the root first
function readParts(file: JsonFile): string[] {
    const text = writeJson(file);
    return findValueRanges(file).map(({ from, to }) => text.slice(from, to));
}

function findPart(file: JsonFile, offset: number): string | undefined {
    const place = findValueAt(findValueRanges(file), offset);
    const range = findValueRanges(file).find(({ valueId }) => valueId === place?.valueId);
    return range && writeJson(file).slice(range.from, range.to);
}

test("gives the place of every field and item, in file order", () => {
    expect(readParts(readJson(TEXT)).slice(1)).toEqual([
        '"name": "web"',
        '"ports": [80, 443]',
        "80",
        "443",
        '"nested": [[1], {}]',
        "[1]",
        "1",
        "{}",
    ]);
    expect(readParts(readJson(" 5 "))).toEqual(["5"]);
});

test("gives the place of new values, which have no text of their own yet", () => {
    const file = readJson('{"a": 1}');
    const list: JsonValue = {
        kind: "list",
        id: -1,
        items: [{ value: { kind: "null", id: -2 } }, { value: { kind: "text", id: -3, text: "x" } }],
    };
    const root = { kind: "object", id: -4, fields: [{ key: "a", value: list }] } as const;
    expect(readParts({ ...file, root }).slice(2)).toEqual(["null", '"x"']);
});

test("finds the innermost value at an offset", () => {
    const file = readJson(TEXT);
    expect(findPart(file, TEXT.indexOf("name"))).toBe('"name": "web"');
    expect(findPart(file, TEXT.indexOf("80"))).toBe("80");
    expect(findPart(file, TEXT.indexOf("80") + 2)).toBe("80");
    expect(findPart(file, TEXT.indexOf(" 443"))).toBe('"ports": [80, 443]');
    expect(findPart(file, TEXT.indexOf("[1]") + 3)).toBe("[1]");
    expect(findPart(file, TEXT.indexOf("public"))).toBe(TEXT.slice(TEXT.indexOf("{"), TEXT.lastIndexOf("}") + 1));
});

test("gives the objects and lists around a value, the root first", () => {
    const file = readJson(TEXT);
    const ranges = findValueRanges(file);
    const place = findValueAt(ranges, TEXT.indexOf("1]"));
    const parts = place?.containerIds.map((id) => ranges.findIndex(({ valueId }) => valueId === id));
    expect(parts).toEqual([0, 5, 6]);
    expect(findValueAt(ranges, TEXT.indexOf("{"))).toEqual({ valueId: file.root.id, containerIds: [] });
});

test("finds nothing outside the data", () => {
    const ranges = findValueRanges(readJson(TEXT));
    expect(findValueAt(ranges, 0)).toBeUndefined();
    expect(findValueAt(ranges, TEXT.length)).toBeUndefined();
});

test("finds the same letter after the file was laid out anew", () => {
    const file = readJson(TEXT);
    const minified = minify(file);
    const oldText = writeJson(file);
    const newText = writeJson(minified);
    for (const part of ['ame"', 'eb"', "443", "[1]", "{}"]) {
        const offset = findSameOffset(findValueRanges(file), findValueRanges(minified), oldText.indexOf(part));
        expect(newText.slice(offset, offset + part.length)).toBe(part);
    }
    expect(findSameOffset(findValueRanges(file), findValueRanges(minified), 3)).toBe(0); // above the data
});
