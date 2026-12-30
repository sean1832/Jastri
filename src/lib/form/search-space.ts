// height of the search bar and the gap above it, and what each further line adds
const BAR_PIXELS = 48;
const REPLACE_PIXELS = 30;
const PROBLEM_PIXELS = 22;

/**
 * Space above the first line of a page, so that it can scroll clear of an open search bar.
 *
 * @param isReplaceOpen - Whether the bar has the row to replace.
 * @param hasProblem - Whether that row says why nothing may be replaced.
 * @returns Height, in pixels.
 */
export function findSearchSpace(isReplaceOpen: boolean, hasProblem: boolean): number {
    if (!isReplaceOpen) {
        return BAR_PIXELS;
    }
    return BAR_PIXELS + REPLACE_PIXELS + (hasProblem ? PROBLEM_PIXELS : 0);
}
