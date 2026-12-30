import { expect, test } from "vitest";
import { findFollowingTop, pickGuidingRows } from "./scroll-link";

// the second row is a closed object of 1,000 lines
const ROWS = [
    { formTop: 40, textTop: 20 },
    { formTop: 80, textTop: 40 },
    { formTop: 120, textTop: 20_040 },
];

test("puts the same value at the top of both sides", () => {
    for (const { formTop, textTop } of ROWS) {
        expect(findFollowingTop(ROWS, "form", formTop)).toBe(textTop);
        expect(findFollowingTop(ROWS, "text", textTop)).toBe(formTop);
    }
    expect(findFollowingTop(ROWS, "form", 0)).toBe(0);
});

test("moves evenly between two rows", () => {
    expect(findFollowingTop(ROWS, "form", 60)).toBe(30);
    expect(findFollowingTop(ROWS, "text", 30)).toBe(60);
});

test("holds the form at a closed object while the text passes its lines", () => {
    expect(findFollowingTop(ROWS, "text", 240) - 80).toBeLessThan(1);
    expect(findFollowingTop(ROWS, "text", 20_039)).toBeLessThan(120);
});

test("holds the text at a closed object with many lines until the form is past its row", () => {
    expect(findFollowingTop(ROWS, "form", 81)).toBe(40);
    expect(findFollowingTop(ROWS, "form", 119)).toBe(40);
    expect(findFollowingTop(ROWS, "form", 120)).toBe(20_040);
});

test("stays at the last row below it", () => {
    expect(findFollowingTop(ROWS, "text", 90_000)).toBe(120);
    expect(findFollowingTop([], "form", 50)).toBe(0);
});

test("takes the first of several rows on one line", () => {
    const sameLine = [
        { formTop: 40, textTop: 20 },
        { formTop: 80, textTop: 20 },
        { formTop: 120, textTop: 40 },
    ];
    expect(pickGuidingRows(sameLine)).toEqual([sameLine[0], sameLine[2]]);
    expect(findFollowingTop(pickGuidingRows(sameLine), "text", 20)).toBe(40);
});
