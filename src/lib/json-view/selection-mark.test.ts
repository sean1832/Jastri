import { Text } from "@codemirror/state";
import { expect, test } from "vitest";
import { hasOwnLines } from "./selection-mark";

function hasOwn(text: string, part: string): boolean {
    const from = text.indexOf(part);
    return hasOwnLines(Text.of(text.split("\n")), { from, to: from + part.length });
}

test("marks whole lines for a value that has them for itself", () => {
    expect(hasOwn('{\n  "a": 1,\n  "b": 2\n}', '"a": 1')).toBe(true);
    expect(hasOwn('{\n  "a": 1, // one\n  "b": 2\n}', '"a": 1')).toBe(true);
    expect(hasOwn('{\n  "a": [\n    1\n  ],\n  "b": 2\n}', '"a": [\n    1\n  ]')).toBe(true);
});

test("marks only the value when others are on its lines", () => {
    expect(hasOwn("[1, 2]", "1")).toBe(false);
    expect(hasOwn("[\n  1, 2\n]", "1")).toBe(false);
    expect(hasOwn("[\n  1, 2\n]", "2")).toBe(false);
    expect(hasOwn("[{\n  1\n}, {\n  2\n}]", "{\n  2\n}")).toBe(false);
});
