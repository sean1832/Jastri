// stronger than one selected row, so the user can count them. The color goes on behind the drag handle
const SEVERAL_COLOR =
    "relative bg-ring/20 hover:bg-linear-to-r hover:from-accent hover:to-accent before:absolute before:inset-y-0 before:-left-4 before:w-4 before:border-l-2 before:border-ring before:bg-ring/20";

/**
 * Classes for the background of a row.
 *
 * @param isSelected - Whether the row is selected.
 * @param isOneOfSeveral - Whether other rows are selected with it.
 * @returns Classes, with the hover color.
 */
export function getRowColor(isSelected: boolean, isOneOfSeveral: boolean): string {
    if (isOneOfSeveral) {
        return SEVERAL_COLOR;
    }
    return isSelected ? "bg-muted hover:bg-accent" : "hover:bg-accent";
}
