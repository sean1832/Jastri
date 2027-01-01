import { findParent } from "../document/edits";
import type { Entry, JsonValue, ListValue, ObjectValue } from "../document/value";
import type { PastePlace } from "./paste-place";

/** Side of a row. */
export type RowSide = "above" | "below";

/** Where a new value goes, with the row beside it on screen. */
export interface InsertPlace extends PastePlace {
    /** Id of the value in the row beside it, which is in the same object or list. */
    readonly rowId: number;
    /** Side of that row. Below an open object or list is below everything in it. */
    readonly side: RowSide;
}

/**
 * Place beside a row, in the same object or list.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the row.
 * @param side - Side of the row.
 * @returns Place, undefined for the root and for an unknown id.
 */
export function findPlaceBeside(root: JsonValue, valueId: number, side: RowSide): InsertPlace | undefined {
    const parent = findParent(root, valueId);
    if (parent === undefined) {
        return undefined;
    }
    const rowIndex = getEntries(parent).findIndex(({ value }) => value.id === valueId);
    const index = side === "above" ? rowIndex : rowIndex + 1;
    return { containerId: parent.id, index, rowId: valueId, side };
}

/**
 * Place at the edge of a row, as it looks on screen. Below the heading of an open object or list, that is inside it.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the row.
 * @param side - Edge of the row.
 * @param isOpen - Tells whether the rows of an object or list are on screen, by its id.
 * @returns Place, undefined for an unknown id. Undefined below the heading of an empty one too, as its Add button is
 * there.
 */
export function findPlaceAtEdge(
    root: JsonValue,
    valueId: number,
    side: RowSide,
    isOpen: (id: number) => boolean,
): InsertPlace | undefined {
    const place = findPlaceBeside(root, valueId, side);
    if (place === undefined || side === "above" || !isOpen(valueId)) {
        return place;
    }
    const parent = findParent(root, valueId);
    const value = parent && getEntries(parent)[place.index - 1].value;
    if (value?.kind !== "object" && value?.kind !== "list") {
        return place;
    }
    const firstEntry = getEntries(value).at(0);
    return firstEntry && { containerId: value.id, index: 0, rowId: firstEntry.value.id, side: "above" };
}

function getEntries(container: ObjectValue | ListValue): readonly Entry[] {
    return container.kind === "object" ? container.fields : container.items;
}
