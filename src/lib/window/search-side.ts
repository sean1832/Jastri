import type { FileView } from "./open-file.svelte";

/** Part of a tab that the search bar searches. */
export type SearchSide = "form" | "json";

/**
 * Side to search in a view. Side by side, it is the one that the user was in last.
 *
 * @param view - What the tab shows.
 * @param lastSide - Side that had the focus last.
 * @returns Side that is on screen.
 */
export function findSearchSide(view: FileView, lastSide: SearchSide): SearchSide {
    return view === "both" ? lastSide : view;
}
