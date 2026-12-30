import { expect, test } from "vitest";
import { findEntryColumn } from "./cursor-column";

const LINE = '  "port": 80, ';

test("moves a cursor beside an entry to the entry", () => {
    expect(findEntryColumn(LINE, 0)).toBe(2);
    expect(findEntryColumn(LINE, LINE.length)).toBe(LINE.indexOf(","));
    expect(findEntryColumn(LINE, LINE.indexOf(",") + 1)).toBe(LINE.indexOf(","));
    expect(findEntryColumn(`${LINE}// web`, LINE.indexOf(",") + 1)).toBe(LINE.indexOf(","));
});

test("leaves a cursor in an entry, between two entries, and in an empty line", () => {
    expect(findEntryColumn(LINE, 5)).toBe(5);
    expect(findEntryColumn("[1, 2]", 3)).toBe(3);
    expect(findEntryColumn("   ", 1)).toBe(1);
});
