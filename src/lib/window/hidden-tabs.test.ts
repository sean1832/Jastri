import { expect, test } from "vitest";
import { findHiddenTabs } from "./hidden-tabs";

const PLACES = [0, 100, 200, 300, 400].map((left) => ({ left, width: 100 }));

test("no tab is hidden in a bar that holds them all", () => {
    expect(findHiddenTabs(PLACES, 0, 500)).toEqual({ before: [], after: [] });
    expect(findHiddenTabs([], 0, 500)).toEqual({ before: [], after: [] });
});

test("the tabs past either end are hidden", () => {
    expect(findHiddenTabs(PLACES, 0, 200)).toEqual({ before: [], after: [2, 3, 4] });
    expect(findHiddenTabs(PLACES, 100, 200)).toEqual({ before: [0], after: [3, 4] });
    expect(findHiddenTabs(PLACES, 300, 200)).toEqual({ before: [0, 1, 2], after: [] });
});

test("a tab that is cut off counts as hidden", () => {
    expect(findHiddenTabs(PLACES, 50, 300)).toEqual({ before: [0], after: [3, 4] });
});

test("a part of a pixel hides no tab", () => {
    expect(findHiddenTabs(PLACES, 100.4, 199.4)).toEqual({ before: [0], after: [3, 4] });
});
