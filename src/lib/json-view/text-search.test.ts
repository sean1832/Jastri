import { expect, test } from "vitest";
import { findNextPlace, findSelectedNumber } from "./text-search";

const PLACES = [10, 20, 30]; // of a text with 4 characters

test("goes to the next result from the cursor, and after the last one to the first", () => {
    expect(findNextPlace(PLACES, 4, { from: 0, to: 0 }, "next")).toBe(10);
    expect(findNextPlace(PLACES, 4, { from: 10, to: 10 }, "next")).toBe(10);
    expect(findNextPlace(PLACES, 4, { from: 10, to: 14 }, "next")).toBe(20);
    expect(findNextPlace(PLACES, 4, { from: 30, to: 34 }, "next")).toBe(10);
});

test("goes to the previous result, and before the first one to the last", () => {
    expect(findNextPlace(PLACES, 4, { from: 25, to: 25 }, "previous")).toBe(20);
    expect(findNextPlace(PLACES, 4, { from: 20, to: 24 }, "previous")).toBe(10);
    expect(findNextPlace(PLACES, 4, { from: 10, to: 14 }, "previous")).toBe(30);
});

test("goes nowhere without results", () => {
    expect(findNextPlace([], 4, { from: 0, to: 0 }, "next")).toBeUndefined();
    expect(findNextPlace([], 4, { from: 0, to: 0 }, "previous")).toBeUndefined();
});

test("numbers the selected result", () => {
    expect(findSelectedNumber(PLACES, 4, { from: 20, to: 24 })).toBe(2);
    expect(findSelectedNumber(PLACES, 4, { from: 20, to: 20 })).toBeNull();
    expect(findSelectedNumber(PLACES, 4, { from: 21, to: 25 })).toBeNull();
    expect(findSelectedNumber([], 4, { from: 0, to: 4 })).toBeNull();
});
