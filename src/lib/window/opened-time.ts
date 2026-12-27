/**
 * Time a file was last opened, for showing on screen.
 *
 * @param openedAt - Time it was opened.
 * @param now - Current time.
 * @returns "Today" with the time, "Yesterday", or the date.
 */
export function formatOpenedTime(openedAt: Date, now: Date): string {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    switch (openedAt.toDateString()) {
        case now.toDateString():
            return `Today, ${openedAt.toLocaleTimeString(undefined, { timeStyle: "short" })}`;
        case yesterday.toDateString():
            return "Yesterday";
        default:
            return openedAt.toLocaleDateString(undefined, { dateStyle: "medium" });
    }
}
