import type { SelectItem } from "../controls/Select.svelte";
import { findComputerOffset } from "../document/date-time-text";
import type { DateTimeParts } from "../document/date-time-text";

const NO_OFFSET = "none"; // the list takes an empty value for nothing picked

// in use today, daylight saving included, https://en.wikipedia.org/wiki/List_of_UTC_offsets
const HALF_HOUR_OFFSETS = ["-09:30", "-03:30", "-02:30", "+03:30", "+04:30", "+05:30", "+06:30", "+09:30", "+10:30"];
const QUARTER_HOUR_OFFSETS = ["+05:45", "+08:45", "+12:45", "+13:45"];
const HOUR_MIN = -12;
const HOUR_MAX = 14;

/**
 * Entries of the list of UTC offsets.
 *
 * @param parts - Date and time whose offset the list changes.
 * @returns Usual choices, then every other offset from west to east. The offset of the computer needs a date.
 */
export function buildOffsetItems(parts: DateTimeParts): SelectItem[][] {
    const usualItems: SelectItem[] = [
        { value: "Z", label: "UTC" },
        { value: NO_OFFSET, label: "No offset" },
    ];
    if (parts.date !== "") {
        const computerOffset = findComputerOffset(parts.date, parts.time);
        usualItems.unshift({ value: computerOffset, label: `This computer (${computerOffset})` });
    }
    const usualValues = usualItems.map(({ value }) => value);
    const offsets = new Set([...buildHourOffsets(), ...HALF_HOUR_OFFSETS, ...QUARTER_HOUR_OFFSETS]);
    if (parts.offset !== null && parts.offset !== "") {
        offsets.add(parts.offset); // a file can hold any
    }
    const otherItems = [...offsets]
        .filter((offset) => !usualValues.includes(offset))
        .sort((left, right) => toMinutes(left) - toMinutes(right))
        .map((offset) => ({ value: offset, label: offset }));
    return [usualItems, otherItems];
}

/**
 * Value of an offset in the list.
 *
 * @param offset - Offset such as `Z` or `+11:00`. Empty for none.
 * @returns Value of its entry.
 */
export function toOffsetValue(offset: string): string {
    return offset === "" ? NO_OFFSET : offset;
}

/**
 * Offset of a value in the list.
 *
 * @param value - Value of the picked entry.
 * @returns Offset such as `Z` or `+11:00`. Empty for none.
 */
export function fromOffsetValue(value: string): string {
    return value === NO_OFFSET ? "" : value;
}

// without 0, which is UTC
function buildHourOffsets(): string[] {
    const hours = Array.from({ length: HOUR_MAX - HOUR_MIN + 1 }, (_, index) => HOUR_MIN + index);
    return hours
        .filter((hour) => hour !== 0)
        .map((hour) => `${hour < 0 ? "-" : "+"}${String(Math.abs(hour)).padStart(2, "0")}:00`);
}

function toMinutes(offset: string): number {
    const minutes = Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6));
    return offset.startsWith("-") ? -minutes : minutes;
}
