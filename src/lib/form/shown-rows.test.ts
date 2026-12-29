import { expect, test } from "vitest";
import { ShownRows } from "./shown-rows.svelte";

/** Rows 0 to 299 of a list that shows its first 200, with the last one added since. */
function buildRows(): { rows: number[]; shown: ShownRows } {
    const rows = Array.from({ length: 299 }, (_, index) => index);
    const shown = new ShownRows(() => rows.length);
    shown.makeRoom(rows.length);
    rows.push(299);
    return { rows, shown };
}

function insert(rows: number[], shown: ShownRows, index: number): readonly number[] {
    shown.makeRoom(index);
    rows.splice(index, 0, -1);
    return shown.findShown(rows);
}

test("shows the first rows and the ones added at the end", () => {
    const { rows, shown } = buildRows();
    expect(shown.findShown(rows).slice(-2)).toEqual([199, 299]);
    expect(shown.hiddenCount).toBe(99);
    expect(shown.toIndex(200)).toBe(299);
});

test("keeps a new row and its neighbors on screen, wherever it goes", () => {
    const start = buildRows();
    expect(insert(start.rows, start.shown, 0).slice(-2)).toEqual([199, 299]);
    const boundary = buildRows();
    expect(insert(boundary.rows, boundary.shown, 200).slice(-3)).toEqual([199, -1, 299]);
    const end = buildRows();
    expect(insert(end.rows, end.shown, 300).slice(-3)).toEqual([199, 299, -1]);
});

test("follows a row that moves to a hidden place", () => {
    const { rows, shown } = buildRows();
    shown.follow(199, 200);
    rows.splice(199, 2, 200, 199);
    expect(shown.findShown(rows).slice(-2)).toEqual([199, 299]);
});
