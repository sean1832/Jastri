import type { Entry, JsonValue } from "../document/value";

/** Several rows that are selected together. */
export interface RowSelection {
    /** Ids of the values in the rows. */
    readonly ids: ReadonlySet<number>;
    /** Id of the value in the row where a range starts. */
    readonly anchorId: number;
    /** Id of the value in the active row, which has the focus. */
    readonly activeId: number;
}

/** The selected rows that are on screen, two or more. */
export interface ShownSelection extends RowSelection {
    /** Number and kind of the rows, such as "3 fields". */
    readonly countLabel: string;
}

/**
 * Selection with a row added, or taken out when it is in there.
 *
 * @param ids - Ids of the values in the selected rows.
 * @param id - Id of the value in the row.
 * @returns New selection. The row is the active one, or else the last of the others. The only row stays.
 */
export function toggleRow(ids: ReadonlySet<number>, id: number): RowSelection {
    const newIds = new Set(ids);
    if (!newIds.delete(id) || newIds.size === 0) {
        newIds.add(id);
    }
    const activeId = newIds.has(id) ? id : ([...newIds].at(-1) ?? id);
    return { ids: newIds, anchorId: activeId, activeId };
}

/**
 * Selection of every row between two rows.
 *
 * @param rowIds - Ids of the values in the rows on screen, in order.
 * @param anchorId - Id of the value in the first row, above or below the other. Null without one.
 * @param id - Id of the value in the other row, which is the active one.
 * @returns New selection. Only the other row when the first one is not on screen.
 */
export function selectRange(rowIds: readonly number[], anchorId: number | null, id: number): RowSelection {
    const anchorIndex = rowIds.findIndex((rowId) => rowId === anchorId);
    const index = rowIds.indexOf(id);
    if (anchorId === null || anchorIndex === -1 || index === -1) {
        return { ids: new Set([id]), anchorId: id, activeId: id };
    }
    const ids = new Set(rowIds.slice(Math.min(anchorIndex, index), Math.max(anchorIndex, index) + 1));
    return { ids, anchorId, activeId: id };
}

/**
 * Selection without the rows that are gone, or hidden in a closed object or list.
 *
 * @param root - Root value of the rows.
 * @param openIds - Ids of the open objects and lists. The root is always open.
 * @param selection - Selection to look at.
 * @returns Selection in the order of the rows. Null when fewer than two are left.
 */
export function findShownSelection(
    root: JsonValue,
    openIds: ReadonlySet<number>,
    selection: RowSelection,
): ShownSelection | null {
    const shownIds = new Set<number>();
    const fieldCount = addShownIds(root, openIds, selection.ids, shownIds);
    if (shownIds.size < 2) {
        return null;
    }
    return { ...selection, ids: shownIds, countLabel: buildCountLabel(shownIds.size, fieldCount) };
}

// gives the number of fields among them
function addShownIds(
    value: JsonValue,
    openIds: ReadonlySet<number>,
    ids: ReadonlySet<number>,
    shownIds: Set<number>,
): number {
    if (value.kind !== "object" && value.kind !== "list") {
        return 0;
    }
    const entries: readonly Entry[] = value.kind === "object" ? value.fields : value.items;
    let fieldCount = 0;
    for (const entry of entries) {
        const { id } = entry.value;
        if (ids.has(id)) {
            shownIds.add(id);
            fieldCount += "key" in entry ? 1 : 0;
        }
        if (openIds.has(id)) {
            fieldCount += addShownIds(entry.value, openIds, ids, shownIds);
        }
    }
    return fieldCount;
}

function buildCountLabel(rowCount: number, fieldCount: number): string {
    switch (fieldCount) {
        case rowCount:
            return `${rowCount} fields`;
        case 0:
            return `${rowCount} items`;
        default:
            return `${rowCount} rows`;
    }
}
