import { expect, test } from "vitest";
import { findComputerOffset } from "../document/date-time-text";
import { buildOffsetItems, fromOffsetValue, toOffsetValue } from "./offset-items";

const DATE = "2026-12-28";
const TIME = "14:30:00";

test("offers the computer, UTC and no offset first", () => {
    const [usualItems] = buildOffsetItems({ date: DATE, time: TIME, offset: "" });
    const computerOffset = findComputerOffset(DATE, TIME);
    expect(usualItems.map(({ label }) => label)).toEqual([`This computer (${computerOffset})`, "UTC", "No offset"]);
});

test("leaves the computer out for a time alone, since its offset depends on the date", () => {
    const [usualItems] = buildOffsetItems({ date: "", time: TIME, offset: "Z" });
    expect(usualItems.map(({ label }) => label)).toEqual(["UTC", "No offset"]);
});

test("lists the other offsets from west to east", () => {
    const [, otherItems] = buildOffsetItems({ date: "", time: TIME, offset: "Z" });
    const labels = otherItems.map(({ label }) => label);
    expect(labels.slice(0, 5)).toEqual(["-12:00", "-11:00", "-10:00", "-09:30", "-09:00"]);
    expect(labels.slice(-3)).toEqual(["+13:00", "+13:45", "+14:00"]);
    expect(labels).not.toContain("+00:00");
});

test("lists an unusual offset from the file in its place", () => {
    const [, otherItems] = buildOffsetItems({ date: "", time: TIME, offset: "-00:44" });
    const labels = otherItems.map(({ label }) => label);
    expect(labels.slice(labels.indexOf("-01:00"), labels.indexOf("+01:00") + 1)).toEqual([
        "-01:00",
        "-00:44",
        "+01:00",
    ]);
});

test("lists every offset once", () => {
    const values = buildOffsetItems({ date: DATE, time: TIME, offset: "+05:30" })
        .flat()
        .map(({ value }) => value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toContain("+05:30");
});

test.each(["", "Z", "+11:00"])("turns the offset %j into a list value and back", (offset) => {
    expect(toOffsetValue(offset)).not.toBe("");
    expect(fromOffsetValue(toOffsetValue(offset))).toBe(offset);
});
