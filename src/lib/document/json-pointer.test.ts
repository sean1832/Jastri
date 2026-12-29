import { expect, test } from "vitest";
import { readPointer, writePointer } from "./json-pointer";

test("writes the way to a value", () => {
    expect(writePointer(["dishes", 0, "tags", 2])).toBe("/dishes/0/tags/2");
    expect(writePointer([])).toBe("");
});

test("reads back keys with a slash, a tilde, or nothing in them", () => {
    const keys = ["a/b", "~1", "", "c~d"];
    expect(readPointer(writePointer(keys))).toEqual(keys);
});

test("refuses text that is not a pointer", () => {
    expect(readPointer("dishes/0")).toBeUndefined();
});
