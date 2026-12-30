/** Where a field or item is in the text of its file. */
export interface ValueRange {
    /** Id of the value. */
    readonly valueId: number;
    /** Index of the range of the object or list around it. -1 for the root. */
    readonly parentIndex: number;
    /** Offset of the key, or of the value when it has none. */
    readonly from: number;
    /** Offset of the value itself, after any key. */
    readonly valueFrom: number;
    /** Offset after the value. */
    readonly to: number;
}

/** A value, and the objects and lists around it. */
export interface ValuePlace {
    readonly valueId: number;
    /** Ids of the objects and lists around it, the root first. Empty for the root itself. */
    readonly containerIds: readonly number[];
}

/**
 * Innermost value at an offset.
 *
 * @param ranges - Ranges of all values, in file order.
 * @param offset - Offset in the text of the file. The end of a value still belongs to it.
 * @returns Value, undefined for an offset outside the data.
 */
export function findValueAt(ranges: readonly ValueRange[], offset: number): ValuePlace | undefined {
    let index = findLastStart(ranges, offset);
    while (index !== -1 && ranges[index].to < offset) {
        index = ranges[index].parentIndex;
    }
    if (index === -1) {
        return undefined;
    }
    const containerIds: number[] = [];
    let parentIndex = ranges[index].parentIndex;
    while (parentIndex !== -1) {
        containerIds.unshift(ranges[parentIndex].valueId);
        parentIndex = ranges[parentIndex].parentIndex;
    }
    return { valueId: ranges[index].valueId, containerIds };
}

/**
 * Offset of the same place after the file was laid out anew.
 *
 * @param oldRanges - Ranges before.
 * @param newRanges - Ranges of the same values after.
 * @param offset - Offset before.
 * @returns Offset at the same letter of a key or value. Beside them, the closest place in the value above.
 */
export function findSameOffset(
    oldRanges: readonly ValueRange[],
    newRanges: readonly ValueRange[],
    offset: number,
): number {
    const index = findLastStart(oldRanges, offset);
    const oldRange = oldRanges.at(Math.max(index, 0));
    const newRange = newRanges.at(Math.max(index, 0));
    if (index === -1 || oldRange === undefined || newRange === undefined) {
        return 0;
    }
    if (offset < oldRange.valueFrom) {
        return Math.min(newRange.from + offset - oldRange.from, newRange.valueFrom);
    }
    const nextStart = newRanges.at(index + 1)?.from ?? Infinity;
    return Math.min(newRange.valueFrom + offset - oldRange.valueFrom, newRange.to, nextStart);
}

// binary search for the last range that starts at or before the offset, -1 for none
function findLastStart(ranges: readonly ValueRange[], offset: number): number {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (ranges[middle].from <= offset) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low - 1;
}
