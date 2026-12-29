import { expect, test } from "vitest";
import { changeParts, completeDate, completeTime, isDateStart, isDateText } from "./date-time-text";
import { isTimeStart, joinDateTime, splitDateTime } from "./date-time-text";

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

test.each(["r", "28/", "20261", "2026-123", "2026-12-28", "2026-02-30"])(
    "does not take %j for the start of a date",
    (text) => {
        expect(isDateStart(text)).toBe(false);
    },
);

test("completes a date only when the day exists", () => {
    expect(completeDate(" 2026-12-28 ")).toBe("2026-12-28");
    expect(completeDate("")).toBe("");
    expect(completeDate("2026-12-2")).toBeNull();
    expect(completeDate("2026-02-30")).toBeNull();
});

test.each([
    ["14:30", "14:30:00"],
    ["9:30", "09:30:00"],
    ["23:59:59", "23:59:59"],
    ["14:30:15.250", "14:30:15.250"],
    [" ", ""],
])("completes the time %j to %j", (typed, expected) => {
    expect(completeTime(typed)).toBe(expected);
});

test.each(["14", "14:3", "24:00", "14:60", "14:30:", "2pm", "14:30Z"])("does not take %j for a whole time", (typed) => {
    expect(completeTime(typed)).toBeNull();
});

test.each(["", "1", "14", "9:", "14:3", "14:30:", "14:30:1", "14:30:15."])(
    "takes %j for the start of a time",
    (typed) => {
        expect(isTimeStart(typed)).toBe(true);
    },
);

test.each(["r", "25", "14:6", "25:30", "14:30:7", "143"])("does not take %j for the start of a time", (typed) => {
    expect(isTimeStart(typed)).toBe(false);
});

test.each([
    ["", { date: "", time: "", offset: null }],
    ["2026-12-28", { date: "2026-12-28", time: "", offset: null }],
    ["14:30:00", { date: "", time: "14:30:00", offset: null }],
    ["14:30:00Z", { date: "", time: "14:30:00", offset: "Z" }],
    ["2026-12-28T14:30", { date: "2026-12-28", time: "14:30", offset: "" }],
    ["2026-12-28T14:30:00.5-03:30", { date: "2026-12-28", time: "14:30:00.5", offset: "-03:30" }],
])("splits %j and joins it back", (text, expected) => {
    const parts = splitDateTime(text);
    expect(parts).toEqual(expected);
    expect(parts && joinDateTime(parts)).toBe(text);
});

test.each(["red", "28/12/2026", "2026-02-30T14:30:00Z", "2026-12-28T25:00:00", "2026-12-28 14:30:00", "2026-12-28T"])(
    "does not split %j",
    (text) => {
        expect(splitDateTime(text)).toBeNull();
    },
);

test.each([
    ["2026-12-28T14:30:00Z", "2026-07-01T14:30:00Z"],
    ["2026-12-28T14:30:00-03:30", "2026-07-01T14:30:00-03:30"],
    ["2026-12-28T14:30:00", "2026-07-01T14:30:00"],
    ["14:30:00Z", "2026-07-01T14:30:00Z"],
])("keeps the offset of %s with a new date", (text, expected) => {
    expect(changeText(text, { date: "2026-07-01" })).toBe(expected);
});

test("gives a new date and time the offset of the computer on that day", () => {
    const winter = changeText("2026-07-01", { time: "14:30:00" });
    expect(winter).toBe(`2026-07-01T14:30:00${findOffset("2026-07-01T14:30:00")}`);
    // the other side of daylight saving, where the computer has it
    expect(changeText(winter, { date: "2026-12-28" })).toBe(`2026-12-28T14:30:00${findOffset("2026-12-28T14:30:00")}`);
});

test("removes one part and leaves the other", () => {
    const text = changeText("2026-12-28", { time: "14:30:00" });
    expect(changeText(text, { time: "" })).toBe("2026-12-28");
    expect(changeText(text, { date: "" })).toBe("14:30:00");
    expect(changeText("2026-12-28", { date: "" })).toBe("");
});

function changeText(text: string, change: { date?: string; time?: string }): string {
    const parts = splitDateTime(text);
    if (parts === null) {
        throw new Error(`Text must be a date and time: ${text}.`);
    }
    return joinDateTime(changeParts(parts, change));
}

// such as GMT+11:00 in the name of the time zone, plain GMT for no offset
function findOffset(localText: string): string {
    const format = new Intl.DateTimeFormat("en", { timeZoneName: "longOffset" });
    const name = format.formatToParts(new Date(localText)).find(({ type }) => type === "timeZoneName")?.value;
    return name?.replace("GMT", "") || "+00:00";
}
