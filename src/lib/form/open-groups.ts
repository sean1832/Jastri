import { isPrimitive } from "../document/value";
import type { Entry, JsonValue } from "../document/value";
import { ROWS_STEP } from "./shown-rows.svelte";

/** Groups and lists that "Expand all" opens. */
export interface GroupsToOpen {
    readonly ids: readonly number[];
    /** Whether some stay closed, as the form would get too many rows. */
    readonly isCutShort: boolean;
}

/**
 * Groups and lists to open, one level after the other from the top. Rows behind "Show more" stay as they are.
 *
 * @param root - Data of a file, or the values of a template.
 * @param rowCountMax - Number of rows that the form may show.
 * @returns Groups and lists inside the root.
 */
export function findGroupsToOpen(root: JsonValue, rowCountMax: number): GroupsToOpen {
    const ids: number[] = [];
    const waiting = [root]; // grows while the loop runs
    let rowCount = 0;
    for (const value of waiting) {
        const shownEntries = getEntries(value).slice(0, ROWS_STEP);
        rowCount += shownEntries.length;
        if (value !== root) {
            if (rowCount > rowCountMax) {
                return { ids, isCutShort: true };
            }
            ids.push(value.id);
        }
        for (const entry of shownEntries) {
            if (!isPrimitive(entry.value)) {
                waiting.push(entry.value);
            }
        }
    }
    return { ids, isCutShort: false };
}

/** What "Collapse all" closes. */
export interface GroupsToClose {
    /** Ids of all groups and lists inside the root. */
    readonly ids: readonly number[];
    /** Field or item directly in the root that holds the selected row. Undefined when that row stays on screen. */
    readonly holderId?: number;
}

/**
 * Groups and lists to close.
 *
 * @param root - Data of a file, or the values of a template.
 * @param selectedId - Id of the value in the selected row. Null when no row is selected.
 * @returns Groups and lists inside the root, and where the selection goes.
 */
export function findGroupsToClose(root: JsonValue, selectedId: number | null): GroupsToClose {
    const ids: number[] = [];
    let holderId: number | undefined;
    for (const { value: topValue } of getEntries(root)) {
        const waiting = [topValue]; // grows while the loop runs
        for (const value of waiting) {
            if (value.id === selectedId && value !== topValue) {
                holderId = topValue.id;
            }
            if (isPrimitive(value)) {
                continue;
            }
            ids.push(value.id);
            for (const entry of getEntries(value)) {
                waiting.push(entry.value);
            }
        }
    }
    return { ids, holderId };
}

function getEntries(value: JsonValue): readonly Entry[] {
    switch (value.kind) {
        case "group":
            return value.fields;
        case "list":
            return value.items;
        default:
            return [];
    }
}
