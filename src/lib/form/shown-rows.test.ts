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

test("shows the rows around a hidden place that a row moves to from far away", () => {
    const rows = Array.from({ length: 1000 }, (_, index) => index);
    const shown = new ShownRows(() => rows.length);
    shown.follow(3, 999);
    rows.push(...rows.splice(3, 1));
    expect(shown.findShown(rows).slice(-2)).toEqual([999, 3]);
    expect(shown.findGap(201)).toEqual({ start: 201, end: 949 });
});

test("shows only some of very many new rows", () => {
    const start = new ShownRows(() => 5000);
    start.makeRoom(3, 4000);
    expect(start.startCount).toBe(400);
    start.makeRoom(5000, 4000);
    expect(start.endCount).toBe(200);
});

/** Rows 0 to 999 of a list that shows its first 200, and the 101 rows around row 600. */
function buildRevealed(): { rows: number[]; shown: ShownRows } {
    const rows = Array.from({ length: 1000 }, (_, index) => index);
    const shown = new ShownRows(() => rows.length);
    shown.reveal(600);
    return { rows, shown };
}

test("shows the rows around a hidden one, with a gap on each side", () => {
    const { rows, shown } = buildRevealed();
    const shownRows = shown.findShown(rows);
    expect([shownRows.length, shownRows[200], shownRows[300]]).toEqual([301, 550, 650]);
    expect([shown.toIndex(199), shown.toIndex(200), shown.toIndex(300)]).toEqual([199, 550, 650]);
    expect([shown.findGap(199), shown.findGap(200), shown.findGap(301)]).toEqual([
        null,
        { start: 200, end: 550 },
        { start: 651, end: 1000 },
    ]);
});

test("changes nothing for a row that shows, and joins rows that meet", () => {
    const { rows, shown } = buildRevealed();
    shown.reveal(640);
    expect(shown.hiddenCount).toBe(699);
    shown.reveal(230);
    expect(shown.findShown(rows).length).toBe(281);
    expect(shown.findGap(281)).toEqual({ start: 281, end: 1000 });
    shown.showMore({ start: 281, end: 1000 });
    expect(shown.findShown(rows).length).toBe(481);
});

test("shows more after the start, or after the rows around a hidden one", () => {
    const after = buildRevealed();
    after.shown.showMore({ start: 651, end: 1000 });
    expect(after.shown.findShown(after.rows).at(-1)).toBe(850);
    const before = buildRevealed();
    before.shown.showMore({ start: 200, end: 550 });
    expect(before.shown.findGap(400)).toEqual({ start: 400, end: 550 });
    before.shown.showMore({ start: 400, end: 550 });
    expect(before.shown.findGap(400)).toBeNull();
    expect(before.shown.hiddenCount).toBe(349);
});

test("keeps the rows around a hidden one when rows are added or moved", () => {
    const { rows, shown } = buildRevealed();
    expect(insert(rows, shown, 0)[201]).toBe(550);
    expect(insert(rows, shown, 652).slice(-2)).toEqual([650, -1]);
    shown.follow(551, 550);
    expect(shown.toIndex(201)).toBe(550);
    shown.follow(600, 3);
    expect(shown.toIndex(201)).toBe(550);
});

test("shows every row of a short list, and no gap", () => {
    const shown = new ShownRows(() => 3);
    expect([shown.hiddenCount, shown.findGap(0), shown.findGap(3)]).toEqual([0, null, null]);
    expect(new ShownRows(() => 0).findGap(0)).toBeNull();
});
