const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_START = /^\d{0,4}$|^\d{4}-\d{0,2}$|^\d{4}-\d{2}-\d{0,2}$/;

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
 * @returns True for the start of a date, such as `2026-1`, and for an empty text.
 */
export function isDateStart(text: string): boolean {
    return DATE_START.test(text);
}
