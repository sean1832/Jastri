import { expect, test } from "vitest";
import { findDropPlace, findMovedIndex, findPointedBox } from "./drop-place";
import type { RowGroup } from "./drop-place";

/** Rows 0 to 2, with an open object as the second one, and an Add button. */
const OUTER: RowGroup = {
    containerId: 1,
    boxes: [
        { index: 0, top: 100, bottom: 136 },
        { index: 1, top: 136, bottom: 240 },
        { index: 2, top: 252, bottom: 288 },
    ],
    end: { index: 3, top: 288 },
};
/** One row and the Add button of the open object. */
const INNER: RowGroup = {
    containerId: 2,
    boxes: [{ index: 0, top: 172, bottom: 208 }],
    end: { index: 1, top: 208 },
};

test("takes the edge nearest to the pointer", () => {
    expect(findDropPlace([OUTER], 110)).toEqual({ containerId: 1, index: 0, y: 100 });
    expect(findDropPlace([OUTER], 125)).toEqual({ containerId: 1, index: 1, y: 136 });
    expect(findDropPlace([OUTER], 180)).toEqual({ containerId: 1, index: 1, y: 136 });
    expect(findDropPlace([OUTER], 220)).toEqual({ containerId: 1, index: 2, y: 252 });
});

test("takes the first or last place for a pointer outside the rows", () => {
    expect(findDropPlace([OUTER], -50)).toEqual({ containerId: 1, index: 0, y: 100 });
    expect(findDropPlace([OUTER], 900)).toEqual({ containerId: 1, index: 3, y: 288 });
    expect(findDropPlace([], 100)).toBeUndefined();
});

test("goes into an open object from the lower half of its heading to the upper half of its Add button", () => {
    const places = [150, 160, 200, 220, 235].map((pointerY) => findDropPlace([OUTER, INNER], pointerY));
    expect(places).toEqual([
        { containerId: 1, index: 1, y: 136 },
        { containerId: 2, index: 0, y: 172 },
        { containerId: 2, index: 1, y: 208 },
        { containerId: 2, index: 1, y: 208 },
        { containerId: 1, index: 2, y: 252 },
    ]);
});

test("takes the place above the Add button of an empty object", () => {
    const empty = { containerId: 3, boxes: [], end: { index: 0, top: 172 } };
    expect(findDropPlace([empty], 180)).toEqual({ containerId: 3, index: 0, y: 172 });
});

test("has a place on both sides of hidden rows", () => {
    const boxes = [
        { index: 199, top: 0, bottom: 36 },
        { index: 950, top: 68, bottom: 104 },
    ];
    expect(findDropPlace([{ containerId: 1, boxes }], 40)).toEqual({ containerId: 1, index: 200, y: 36 });
    expect(findDropPlace([{ containerId: 1, boxes }], 60)).toEqual({ containerId: 1, index: 950, y: 68 });
});

test("finds the row under the pointer", () => {
    expect(findPointedBox(OUTER.boxes, 136)?.index).toBe(1);
    expect(findPointedBox(OUTER.boxes, 245)).toBeUndefined();
});

test("counts the index of a moved row without the row itself", () => {
    expect([0, 1, 2, 3, 4].map((placeIndex) => findMovedIndex(2, placeIndex))).toEqual([0, 1, 2, 2, 3]);
});
