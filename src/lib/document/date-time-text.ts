const HOUR = "(?:[01]\\d|2[0-3])";
const SIXTIETH = "[0-5]\\d"; // minute or second
const TIME = `${HOUR}:${SIXTIETH}(?::${SIXTIETH}(?:\\.\\d+)?)?`;
const OFFSET = `Z|[+-]${HOUR}:${SIXTIETH}`;

const DATE_TIME_TEXT = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})T(${TIME})(${OFFSET})?$`);
const TIME_TEXT = new RegExp(`^(${TIME})(${OFFSET})?$`);
const TYPED_TIME = new RegExp(`^(\\d|${HOUR}):(${SIXTIETH})(?::(${SIXTIETH}(?:\\.\\d+)?))?$`);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_START = /^\d{0,4}$|^\d{4}-\d{0,2}$|^\d{4}-\d{2}-\d?$/;
const TIME_START = new RegExp(
    `^(?:\\d|${HOUR})?$|^(?:\\d|${HOUR}):[0-5]?$|^(?:\\d|${HOUR}):${SIXTIETH}:(?:[0-5]|${SIXTIETH}\\.)?$`,
);

/** A date and time text, taken apart. */
export interface DateTimeParts {
    /** Date such as `2026-12-28`. Empty without one. */
    readonly date: string;
    /** Time such as `14:30:00`. Empty without one. */
    readonly time: string;
    /** UTC offset such as `Z` or `+11:00`. Empty when a date and time has none. Null when the text does not tell. */
    readonly offset: string | null;
}

/**
 * Whether a text is a date in ISO 8601 form, such as `2026-12-28`.
 *
 * @param text - Text to check.
 * @returns True for a day that exists.
 */
export function isDateText(text: string): boolean {
    if (!DATE.test(text)) {
        return false;
    }
    const date = new Date(`${text}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) {
        return false;
    }
    return date.toISOString().startsWith(text); // 2026-02-30 would become 2026-03-02
}

/**
 * Whether more typing can turn a text into a date.
 *
 * @param text - Text to check.
 * @returns True for the start of a date, such as `2026-1`, and for an empty text. False for a whole date.
 */
export function isDateStart(text: string): boolean {
    return DATE_START.test(text);
}

/**
 * Whether more typing can turn a text into a time.
 *
 * @param text - Text to check.
 * @returns True for the start of a time, such as `14:3`, and for an empty text. False for a whole time.
 */
export function isTimeStart(text: string): boolean {
    return TIME_START.test(text);
}

/**
 * Date to save for a typed text.
 *
 * @param typed - Text of the date box.
 * @returns Date, empty for a cleared box, null while the text is not a date.
 */
export function completeDate(typed: string): string | null {
    const text = typed.trim(); // pasted spaces
    if (text === "" || isDateText(text)) {
        return text;
    }
    return null;
}

/**
 * Time to save for a typed text.
 *
 * @param typed - Text of the time box, such as `9:30`.
 * @returns Time with seconds, such as `09:30:00`. Empty for a cleared box, null while the text is not a time.
 */
export function completeTime(typed: string): string | null {
    const text = typed.trim(); // pasted spaces
    if (text === "") {
        return "";
    }
    const match = TYPED_TIME.exec(text);
    if (match === null) {
        return null;
    }
    const [, hour, minute, second = "00"] = match;
    return `${hour.padStart(2, "0")}:${minute}:${second}`;
}

/**
 * Date and time of a text.
 *
 * @param text - Text as in the file.
 * @returns Its parts, all without content for an empty text. Null for a text that is no date and no time.
 */
export function splitDateTime(text: string): DateTimeParts | null {
    if (text === "" || isDateText(text)) {
        return { date: text, time: "", offset: null };
    }
    const timeMatch = TIME_TEXT.exec(text);
    if (timeMatch !== null) {
        return { date: "", time: timeMatch[1], offset: timeMatch[2] ?? null };
    }
    const match = DATE_TIME_TEXT.exec(text);
    if (match === null || !isDateText(match[1])) {
        return null;
    }
    return { date: match[1], time: match[2], offset: match[3] ?? "" };
}

/**
 * Text of a date, a time, or both.
 *
 * @param parts - Parts to join.
 * @returns ISO 8601 text, empty without a date and a time.
 */
export function joinDateTime({ date, time, offset }: DateTimeParts): string {
    if (time === "") {
        return date;
    }
    const timeAndOffset = `${time}${offset ?? ""}`;
    return date === "" ? timeAndOffset : `${date}T${timeAndOffset}`;
}

/**
 * Parts with the date or the time replaced.
 *
 * @param parts - Parts to change.
 * @param change - New date, new time, or both. An empty one is removed.
 * @returns New parts. The offset stays, unless it is the one of this computer. That one follows daylight saving.
 */
export function changeParts(
    parts: DateTimeParts,
    change: Partial<Pick<DateTimeParts, "date" | "time">>,
): DateTimeParts {
    const { date, time } = { ...parts, ...change };
    const isComputerOffset = hasBoth(parts) && parts.offset === findComputerOffset(parts.date, parts.time);
    if (parts.offset !== null && !isComputerOffset) {
        return { date, time, offset: parts.offset };
    }
    const newParts = { date, time, offset: null };
    return hasBoth(newParts) ? { date, time, offset: findComputerOffset(date, time) } : newParts;
}

function hasBoth({ date, time }: DateTimeParts): boolean {
    return date !== "" && time !== "";
}

/**
 * UTC offset of this computer at a date and time.
 *
 * @param date - Date such as `2026-12-28`.
 * @param time - Time such as `14:30:00`, on the clock of the computer.
 * @returns Offset such as `+11:00`, with daylight saving.
 */
export function findComputerOffset(date: string, time: string): string {
    const minutesBehind = Math.round(new Date(`${date}T${time}`).getTimezoneOffset()); // -660 for +11:00
    const minutes = Math.abs(minutesBehind);
    const hourText = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minuteText = String(minutes % 60).padStart(2, "0");
    return `${minutesBehind > 0 ? "-" : "+"}${hourText}:${minuteText}`;
}
