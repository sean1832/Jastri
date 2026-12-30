import { expect, test } from "vitest";
import { findDropPlace, findMovedIndex } from "./drop-place";

/** Rows 0 to 2, with an open object as the second one. */
const ROWS = [
    { index: 0, top: 100, bottom: 136 },
    { index: 1, top: 136, bottom: 336 },
    { index: 2, top: 348, bottom: 384 },
];

test("takes the edge nearest to the pointer", () => {
    expect(findDropPlace(ROWS, 110)).toEqual({ index: 0, y: 100 });
    expect(findDropPlace(ROWS, 125)).toEqual({ index: 1, y: 136 });
    expect(findDropPlace(ROWS, 230)).toEqual({ index: 1, y: 136 });
    expect(findDropPlace(ROWS, 250)).toEqual({ index: 2, y: 348 });
});

test("takes the first or last place for a pointer outside the rows", () => {
    expect(findDropPlace(ROWS, -50)).toEqual({ index: 0, y: 100 });
    expect(findDropPlace(ROWS, 900)).toEqual({ index: 3, y: 384 });
    expect(findDropPlace([], 100)).toBeUndefined();
});

test("has a place on both sides of hidden rows", () => {
    const rows = [
        { index: 199, top: 0, bottom: 36 },
        { index: 950, top: 68, bottom: 104 },
    ];
    expect(findDropPlace(rows, 40)).toEqual({ index: 200, y: 36 });
    expect(findDropPlace(rows, 60)).toEqual({ index: 950, y: 68 });
});

test("counts the index of a moved row without the row itself", () => {
    expect([0, 1, 2, 3, 4].map((placeIndex) => findMovedIndex(2, placeIndex))).toEqual([0, 1, 2, 2, 3]);
});
