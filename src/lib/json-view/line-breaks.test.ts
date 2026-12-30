import { expect, test } from "vitest";
import { findValueRanges, readJson } from "../document/json";
import {
    buildEditorOffsetFinder,
    findEditorOffset,
    findEditorStarts,
    findFileOffset,
    readEditorText,
    writeEditorText,
} from "./line-breaks";

const MIXED = "{\r\n  1\n  2\r\n}\r\n";

test("keeps every line break that is not edited, and gives new lines the one of the file", () => {
    expect(writeEditorText(MIXED)).toBe("{\n  1\n  2\n}\n");
    expect(readEditorText(MIXED, "{\n  1\n  25\n}\n", "\r\n")).toBe("{\r\n  1\n  25\r\n}\r\n");
    expect(readEditorText(MIXED, "{\n  1\n  2\n  3\n}\n", "\r\n")).toBe("{\r\n  1\n  2\r\n  3\r\n}\r\n");
    expect(readEditorText(MIXED, "{\n  2\n}\n", "\r\n")).toBe("{\r\n  2\r\n}\r\n");
    expect(readEditorText(MIXED, "", "\r\n")).toBe("");
    expect(readEditorText(MIXED, writeEditorText(MIXED), "\r\n")).toBe(MIXED);
});

test("finds a place of the file in the editor", () => {
    expect(findEditorOffset(MIXED, MIXED.indexOf("2"))).toBe(writeEditorText(MIXED).indexOf("2"));
    expect(findEditorOffset(MIXED, MIXED.length)).toBe(writeEditorText(MIXED).length);
    expect(findEditorOffset("\r1\r\n2", 5)).toBe(4);
    const findOffset = buildEditorOffsetFinder(MIXED);
    for (const part of ["1", "2", "}"]) {
        expect(findOffset(MIXED.indexOf(part))).toBe(writeEditorText(MIXED).indexOf(part));
    }
});

test("finds where all values start in the editor", () => {
    const text = '{\r\n  "a": [1,\r\n 2],\n  "b": 3\r\n}';
    const ranges = findValueRanges(readJson(text));
    const starts = findEditorStarts(text, ranges);
    expect(ranges.map(({ valueId }) => starts.get(valueId))).toEqual(
        ranges.map(({ from }) => findEditorOffset(text, from)),
    );
});

test("finds a place of the editor in the file", () => {
    expect(findFileOffset(MIXED, writeEditorText(MIXED).indexOf("2"))).toBe(MIXED.indexOf("2"));
    expect(findFileOffset(MIXED, writeEditorText(MIXED).length)).toBe(MIXED.length);
});
