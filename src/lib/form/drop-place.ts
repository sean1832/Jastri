import type { PastePlace } from "./paste-place";

/** Row that another row can be dropped beside, with everything that is open inside it. */
export interface RowBox {
    /** Place in the object or list, from 0. */
    readonly index: number;
    /** Distance of the upper edge from the top of the window, in pixels. */
    readonly top: number;
    /** Distance of the lower edge from the top of the window, in pixels. */
    readonly bottom: number;
}

/** Rows on screen of one object or list. */
export interface RowGroup {
    readonly containerId: number;
    /** From top to bottom. Those behind "Show more" are left out. */
    readonly boxes: readonly RowBox[];
    /** What stands below the last row, such as the Add button. Undefined for nothing. */
    readonly end?: RowGroupEnd;
}

/** Upper edge of what stands below the last row. */
export interface RowGroupEnd {
    /** Number of all fields or items. */
    readonly index: number;
    /** Distance from the top of the window, in pixels. */
    readonly top: number;
}

/** Edge of a row where a dragged row can land. */
export interface DropPlace extends PastePlace {
    /** Distance of the edge from the top of the window, in pixels. */
    readonly y: number;
}

/**
 * Place where a dragged row would land.
 *
 * @param groups - Objects and lists that take the row. One inside another lies between the edges of its own row.
 * @param pointerY - Distance of the pointer from the top of the window, in pixels.
 * @returns Place nearest to the pointer, undefined without any.
 */
export function findDropPlace(groups: readonly RowGroup[], pointerY: number): DropPlace | undefined {
    let nearest: DropPlace | undefined;
    for (const place of groups.flatMap((group) => buildPlaces(group))) {
        if (nearest === undefined || Math.abs(place.y - pointerY) < Math.abs(nearest.y - pointerY)) {
            nearest = place;
        }
    }
    return nearest;
}

// the lower edge of a row counts only when the next row is not on screen, else it is the upper edge of that one
function buildPlaces({ containerId, boxes, end }: RowGroup): DropPlace[] {
    const places: DropPlace[] = [];
    for (const [order, { index, top, bottom }] of boxes.entries()) {
        places.push({ containerId, index, y: top });
        if (boxes.at(order + 1)?.index !== index + 1) {
            places.push({ containerId, index: index + 1, y: bottom });
        }
    }
    if (end !== undefined) {
        places.push({ containerId, index: end.index, y: end.top });
    }
    return places;
}

/**
 * Row under the pointer.
 *
 * @param boxes - Rows on screen.
 * @param pointerY - Distance of the pointer from the top of the window, in pixels.
 * @returns Row with everything that is open inside it, undefined between two rows and outside them.
 */
export function findPointedBox(boxes: readonly RowBox[], pointerY: number): RowBox | undefined {
    return boxes.find(({ top, bottom }) => pointerY >= top && pointerY < bottom);
}

/**
 * Index of a row after it was dropped in its own object or list. The rows behind it move up when it leaves.
 *
 * @param index - Index of the row before.
 * @param placeIndex - Index of the drop place.
 * @returns Index of the row after, the same one for a place directly above or below the row.
 */
export function findMovedIndex(index: number, placeIndex: number): number {
    return placeIndex > index ? placeIndex - 1 : placeIndex;
}
