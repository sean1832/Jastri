import { expect, test } from "vitest";
import { formatOpenedTime } from "./opened-time";

const now = new Date(2027, 0, 1, 0, 30); // half past midnight on New Year's Day

test("shows the time for a file opened today", () => {
    expect(formatOpenedTime(new Date(2027, 0, 1, 0, 5), now)).toMatch(/^Today, .*05/);
});

test("goes by the calendar day, not by 24 hours", () => {
    expect(formatOpenedTime(new Date(2026, 11, 31, 23, 50), now)).toBe("Yesterday");
    expect(formatOpenedTime(new Date(2026, 11, 31, 0, 5), now)).toBe("Yesterday");
});

test("shows the date for anything older", () => {
    expect(formatOpenedTime(new Date(2026, 11, 30, 23, 50), now)).toMatch(/2026/);
});
