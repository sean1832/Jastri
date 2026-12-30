import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import type { DecorationSet } from "@codemirror/view";
import { findTextPlaces } from "../document/search";
import type { SearchDirection, SearchQuery } from "../document/search";
import type { TextRange } from "./selection-mark";

/** Results of a search in the text. */
export interface TextResults {
    readonly count: number;
    /** Number of the selected result, from 1. Null when the selection is no result. */
    readonly selectedNumber: number | null;
}

const LOOK = EditorView.theme({
    ".cm-searchResult": { backgroundColor: "color-mix(in srgb, var(--color-mark) 25%, transparent)" },
    ".cm-selectedResult": { backgroundColor: "var(--color-mark)" },
    ".cm-selectedResult, .cm-selectedResult *": { color: "var(--color-mark-foreground) !important" }, // on top of the colors of JSON
});
const RESULT_MARK = Decoration.mark({ class: "cm-searchResult" });
const SELECTED_MARK = Decoration.mark({ class: "cm-selectedResult" });

const changeQuery = StateEffect.define<SearchQuery | null>();

const shownQuery = StateField.define<SearchQuery | null>({
    create: () => null,
    update(oldQuery, { effects }) {
        let newQuery = oldQuery;
        for (const effect of effects) {
            if (effect.is(changeQuery)) {
                newQuery = effect.value;
            }
        }
        return newQuery;
    },
});

/** Highlight of the searched text. */
export const textSearch: Extension = [shownQuery, EditorView.decorations.of(buildMarks), LOOK];

/**
 * Highlight a text wherever it is.
 *
 * @param editor - Editor to change.
 * @param query - Text to look for. Null highlights nothing.
 */
export function highlightText(editor: EditorView, query: SearchQuery | null): void {
    editor.dispatch({ effects: changeQuery.of(query) });
}

/**
 * Number of the selected result.
 *
 * @param places - Offsets where the results start, in order.
 * @param length - Length of the searched text.
 * @param selection - Selected part of the text.
 * @returns Number from 1, null when the selection is no result.
 */
export function findSelectedNumber(places: readonly number[], length: number, { from, to }: TextRange): number | null {
    const index = countPlacesBefore(places, from);
    return places[index] === from && to === from + length ? index + 1 : null;
}

/**
 * Result to go to. After the last one comes the first.
 *
 * @param places - Offsets where the results start, in order.
 * @param length - Length of the searched text.
 * @param selection - Selected part of the text, or the cursor.
 * @param direction - Way to go.
 * @returns Offset where the result starts, undefined without results.
 */
export function findNextPlace(
    places: readonly number[],
    length: number,
    selection: TextRange,
    direction: SearchDirection,
): number | undefined {
    const countBefore = countPlacesBefore(places, selection.from);
    if (direction === "previous") {
        return places.at(countBefore - 1); // -1 is the last one
    }
    const isAtResult = findSelectedNumber(places, length, selection) !== null;
    const nextIndex = isAtResult ? countBefore + 1 : countBefore;
    return places.at(nextIndex % places.length); // NaN without results, which `at` takes as 0
}

// binary search
function countPlacesBefore(places: readonly number[], offset: number): number {
    let low = 0;
    let high = places.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (places[middle] < offset) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

// only in the lines on screen, so it can run on every key
function buildMarks({ state, visibleRanges }: EditorView): DecorationSet {
    const query = state.field(shownQuery);
    if (query === null || query.text === "") {
        return Decoration.none;
    }
    const { length } = query.text;
    const selected = state.selection.main;
    const marks = new RangeSetBuilder<Decoration>();
    let lastEnd = 0;
    for (const { from, to } of visibleRanges) {
        // a bit more on both sides, for a result or a word that starts or ends there
        const start = Math.max(0, from - length - 1);
        const text = state.sliceDoc(start, to + length + 1);
        for (const place of findTextPlaces(text, query)) {
            const resultFrom = start + place;
            const resultTo = resultFrom + length;
            if (resultTo <= from || resultFrom >= to || resultFrom < lastEnd) {
                continue;
            }
            const isSelected = selected.from === resultFrom && selected.to === resultTo;
            marks.add(resultFrom, resultTo, isSelected ? SELECTED_MARK : RESULT_MARK);
            lastEnd = resultTo;
        }
    }
    return marks.finish();
}
