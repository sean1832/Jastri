const ROWS_STEP = 200; // more at once makes the page slow

/** Which rows of a long group or list are on screen: some at the start, and the new ones at the end. */
export class ShownRows {
    /** Number of rows at the start. */
    startCount = $state(ROWS_STEP);
    /** Number of rows at the end that show even when rows before them do not. */
    endCount = $state(0);
    /** Number of rows between them. */
    readonly hiddenCount: number = $derived.by(() => Math.max(0, this.getRowCount() - this.startCount - this.endCount));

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
        return [...rows.slice(0, this.startCount), ...rows.slice(this.startCount + this.hiddenCount)];
    }

    /**
     * Place among all rows.
     *
     * @param place - Place on screen, from 0.
     * @returns Index in the group or list.
     */
    toIndex(place: number): number {
        return place < this.startCount ? place : place + this.hiddenCount;
    }

    /** Show more rows at the start. */
    showMore(): void {
        this.startCount += ROWS_STEP;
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
        if (index <= this.startCount) {
            this.startCount += shownCount;
            return;
        }
        this.endCount += shownCount;
    }

    /**
     * Keep a row on screen that moves to a hidden place. Call it before the row moves.
     *
     * @param index - Index of the row.
     * @param target - Index that it gets.
     */
    follow(index: number, target: number): void {
        const endIndex = this.startCount + this.hiddenCount;
        if (index < this.startCount && target >= this.startCount) {
            this.startCount += 1;
        }
        if (index >= endIndex && target < endIndex) {
            this.endCount += 1;
        }
    }
}
