import { findParent } from "../document/edits";
import type { Entry, GroupValue, JsonValue, ListValue } from "../document/value";

/** Where a pasted value goes. */
export interface PastePlace {
    /** Id of the group or list. */
    readonly containerId: number;
    /** Place among its fields or items, from 0. */
    readonly index: number;
}

/**
 * Place directly below a row, as in a text editor. Below an open group or list, that is inside it.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the row.
 * @param isOpen - Tells whether the rows of a group or list are on screen, by its id. The ones of the root always are.
 * @returns Place, undefined for an unknown id.
 */
export function findPlaceBelow(
    root: JsonValue,
    valueId: number,
    isOpen: (id: number) => boolean,
): PastePlace | undefined {
    if (isOpen(valueId)) {
        return { containerId: valueId, index: 0 };
    }
    let id = valueId;
    let parent = findParent(root, id);
    while (parent !== undefined && parent !== root && !isOpen(parent.id)) {
        id = parent.id; // closed over the row
        parent = findParent(root, id);
    }
    if (parent === undefined) {
        return undefined;
    }
    const index = getEntries(parent).findIndex((entry) => entry.value.id === id);
    return { containerId: parent.id, index: index + 1 };
}

/**
 * Place after everything in a group or list.
 *
 * @param container - Group or list.
 * @returns Place after its last field or item.
 */
export function findPlaceAtEnd(container: GroupValue | ListValue): PastePlace {
    return { containerId: container.id, index: getEntries(container).length };
}

function getEntries(container: GroupValue | ListValue): readonly Entry[] {
    return container.kind === "group" ? container.fields : container.items;
}
