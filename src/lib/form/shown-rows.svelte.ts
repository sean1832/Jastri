/** Number of rows that an object or list shows at first, and adds with each "Show more". More make the page slow. */
export const ROWS_STEP = 200;
const ROWS_AROUND = 50; // on each side of a row that the user goes to

/** Neighboring rows, by index. */
export interface RowRange {
    readonly start: number;
    /** Index after the last row. */
    readonly end: number;
}

/**
 * Which rows of a long object or list are on screen: some at the start, some around a row, and the new ones at the end.
 */
export class ShownRows {
    /** Number of rows at the start. */
    startCount = $state(ROWS_STEP);
    /** Number of rows at the end that show even when rows before them do not. */
    endCount = $state(0);
    private middle = $state.raw<RowRange | null>(null); // around the row that the user went to
    private readonly ranges: readonly RowRange[] = $derived.by(() => this.buildRanges());
    /** Number of rows that are not on screen. */
    readonly hiddenCount: number = $derived.by(() => {
        const shownCount = this.ranges.reduce((sum, { start, end }) => sum + end - start, 0);
        return this.getRowCount() - shownCount;
    });

    /**
     * @param getRowCount - Gives the number of all rows. It is read again when it changes.
     */
    constructor(private readonly getRowCount: () => number) {}

    /**
     * Rows on screen.
     *
     * @param rows - All rows.
     * @returns The ones on screen, in order.
     */
    findShown<R>(rows: readonly R[]): readonly R[] {
        if (this.hiddenCount === 0) {
            return rows;
        }
        return this.ranges.flatMap(({ start, end }) => rows.slice(start, end));
    }

    /**
     * Place among all rows.
     *
     * @param place - Place on screen, from 0.
     * @returns Index in the object or list.
     */
    toIndex(place: number): number {
        let shownCount = 0;
        for (const { start, end } of this.ranges) {
            const index = start + place - shownCount;
            if (index < end) {
                return index;
            }
            shownCount += end - start;
        }
        return place + this.hiddenCount;
    }

    /**
     * Hidden rows directly before a place.
     *
     * @param place - Place on screen, from 0. The number of rows on screen for the end.
     * @returns Hidden rows, null for none.
     */
    findGap(place: number): RowRange | null {
        let shownCount = 0;
        let shownEnd = 0;
        for (const { start, end } of [...this.ranges, { start: this.getRowCount(), end: this.getRowCount() }]) {
            if (place === shownCount && start > shownEnd) {
                return { start: shownEnd, end: start };
            }
            shownCount += end - start;
            shownEnd = end;
        }
        return null;
    }

    /**
     * Show more rows after those before a gap.
     *
     * @param gap - Gap from `findGap`.
     */
    showMore(gap: RowRange): void {
        const newEnd = gap.start + ROWS_STEP;
        if (this.middle === null || gap.start !== this.middle.end) {
            this.startCount = newEnd;
            return;
        }
        this.middle = { ...this.middle, end: newEnd };
    }

    /**
     * Bring a hidden row on screen, with some rows around it. The ones around the last such row go.
     *
     * @param index - Index of the row.
     */
    reveal(index: number): void {
        if (this.ranges.some(({ start, end }) => index >= start && index < end)) {
            return;
        }
        this.middle = { start: Math.max(0, index - ROWS_AROUND), end: index + ROWS_AROUND + 1 };
    }

    /**
     * Keep new rows and the rows around them on screen. Of very many, only the first or the last ones show. Call it
     * before the rows are added.
     *
     * @param index - Index that the first row gets.
     * @param count - Number of new rows. 1 by default.
     */
    makeRoom(index: number, count = 1): void {
        const shownCount = Math.min(count, ROWS_STEP);
        const { middle } = this;
        if (index <= this.startCount) {
            this.startCount += shownCount;
            this.middle = middle && { start: middle.start + count, end: middle.end + count };
            return;
        }
        if (middle !== null && index >= middle.start && index <= middle.end) {
            this.middle = { ...middle, end: middle.end + shownCount };
            return;
        }
        this.endCount += shownCount;
    }

    /**
     * Keep a row on screen that moves to a hidden place. Far from the rows on screen, some rows around that place show
     * too. Call it before the row moves.
     *
     * @param index - Index of the row.
     * @param target - Index that it gets.
     */
    follow(index: number, target: number): void {
        const { middle } = this;
        const endIndex = this.getRowCount() - this.endCount;
        if (index < this.startCount && target >= this.startCount) {
            this.startCount += 1;
        }
        if (index >= endIndex && target < endIndex) {
            this.endCount += 1;
        }
        const isInMiddle = middle !== null && index >= middle.start && index < middle.end;
        if (isInMiddle && target === middle.start - 1) {
            this.middle = { ...middle, start: target };
        }
        if (isInMiddle && target === middle.end) {
            this.middle = { ...middle, end: target + 1 };
        }
        this.reveal(target);
    }

    // in order, without empty ones, and joined where they meet
    private buildRanges(): RowRange[] {
        const rowCount = this.getRowCount();
        const parts: RowRange[] = [{ start: 0, end: this.startCount }];
        if (this.middle !== null) {
            parts.push(this.middle);
        }
        parts.push({ start: rowCount - this.endCount, end: rowCount });

        const ranges: RowRange[] = [];
        for (const part of parts.toSorted((range, other) => range.start - other.start)) {
            const start = Math.max(0, part.start);
            const end = Math.min(rowCount, part.end);
            const last = ranges.at(-1);
            if (start >= end) {
                continue;
            }
            if (last !== undefined && start <= last.end) {
                ranges[ranges.length - 1] = { start: last.start, end: Math.max(last.end, end) };
                continue;
            }
            ranges.push({ start, end });
        }
        return ranges;
    }
}
