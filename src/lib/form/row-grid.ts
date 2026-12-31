/**
 * Class of the element around the rows of one object or list. They share its columns: the name, the value, and the type.
 * The name is as wide as the longest one beside it, within a limit. The value never gets narrower than a few letters.
 */
export const ROW_GRID = "grid grid-cols-[fit-content(min(180px,35%))_minmax(48px,1fr)_26px] gap-x-2.5 *:col-span-full";

/**
 * Keep the name column as wide as it is, so that the boxes stay in place while a name is typed.
 *
 * @param rows - Element with the class `ROW_GRID`.
 * @returns Lets the column fit its names again.
 */
export function holdNameWidth(rows: HTMLElement): () => void {
    const [nameWidth] = getComputedStyle(rows).gridTemplateColumns.split(" ");
    rows.style.gridTemplateColumns = `${nameWidth} minmax(48px, 1fr) 26px`;
    return () => {
        rows.style.gridTemplateColumns = "";
    };
}
