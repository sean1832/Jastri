import { expect, test } from "vitest";
import { isDateStart, isDateText } from "./date-text";

test.each(["2026-12-28", "2028-02-29", "0001-01-01"])("takes %s for a date", (text) => {
    expect(isDateText(text)).toBe(true);
});

test.each([
    "",
    "red",
    "28/12/2026",
    "2026-1-5",
    "2026-13-01",
    "2026-02-30",
    "2027-02-29",
    "2026-12-28T14:30:00Z",
    " 2026-12-28",
    "2026-12-28\n",
])("does not take %j for a date", (text) => {
    expect(isDateText(text)).toBe(false);
});

test.each(["", "2", "2026", "2026-", "2026-1", "2026-12-2"])("takes %j for the start of a date", (text) => {
    expect(isDateStart(text)).toBe(true);
});

test.each(["r", "28/", "20261", "2026-123", "2026-12-281"])("does not take %j for the start of a date", (text) => {
    expect(isDateStart(text)).toBe(false);
});
