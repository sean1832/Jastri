/** Row that another row can be dropped beside, with everything that is open inside it. */
export interface RowBox {
    /** Place in the object or list, from 0. */
    readonly index: number;
    /** Distance of the upper edge from the top of the window, in pixels. */
    readonly top: number;
    /** Distance of the lower edge from the top of the window, in pixels. */
    readonly bottom: number;
}

/** Edge of a row where a dragged row can land. */
export interface DropPlace {
    /** Number of fields or items before it. */
    readonly index: number;
    /** Distance of the edge from the top of the window, in pixels. */
    readonly y: number;
}

/**
 * Place where a dragged row would land.
 *
 * @param boxes - Rows on screen of one object or list, from top to bottom. Those behind "Show more" are left out.
 * @param pointerY - Distance of the pointer from the top of the window, in pixels.
 * @returns Place nearest to the pointer, undefined without rows.
 */
export function findDropPlace(boxes: readonly RowBox[], pointerY: number): DropPlace | undefined {
    let nearest: DropPlace | undefined;
    for (const place of buildPlaces(boxes)) {
        if (nearest === undefined || Math.abs(place.y - pointerY) < Math.abs(nearest.y - pointerY)) {
            nearest = place;
        }
    }
    return nearest;
}

// the lower edge of a row counts only when the next row is not on screen, else it is the upper edge of that one
function buildPlaces(boxes: readonly RowBox[]): DropPlace[] {
    const places: DropPlace[] = [];
    for (const [order, { index, top, bottom }] of boxes.entries()) {
        places.push({ index, y: top });
        if (boxes.at(order + 1)?.index !== index + 1) {
            places.push({ index: index + 1, y: bottom });
        }
    }
    return places;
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
