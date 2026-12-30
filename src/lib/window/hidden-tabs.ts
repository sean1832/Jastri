/** Place of a tab in the bar, in pixels from the first one. */
export interface TabPlace {
    readonly left: number;
    readonly width: number;
}

/** Tabs that are out of sight at each end of the bar. */
export interface HiddenTabs {
    /** Indexes of those at the left end. */
    readonly before: readonly number[];
    /** Indexes of those at the right end. */
    readonly after: readonly number[];
}

const ROUNDING_PIXELS = 1; // places are whole pixels, the scroll position is not

/**
 * Tabs that do not fit in the bar. One that is cut off counts too.
 *
 * @param places - Places of all tabs, left to right.
 * @param scrollLeft - Distance that the bar is scrolled, in pixels.
 * @param barWidth - Width of the bar, in pixels.
 * @returns Indexes of the hidden tabs. A tab wider than the bar counts for one end only.
 */
export function findHiddenTabs(places: readonly TabPlace[], scrollLeft: number, barWidth: number): HiddenTabs {
    const before: number[] = [];
    const after: number[] = [];
    for (const [index, { left, width }] of places.entries()) {
        if (left < scrollLeft - ROUNDING_PIXELS) {
            before.push(index);
        } else if (left + width > scrollLeft + barWidth + ROUNDING_PIXELS) {
            after.push(index);
        }
    }
    return { before, after };
}
