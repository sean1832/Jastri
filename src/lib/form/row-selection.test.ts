import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Entry, JsonValue } from "../document/value";
import { findShownSelection, selectRange, toggleRow } from "./row-selection";

const ROWS = [1, 2, 3, 4, 5];

test("adds a row, which becomes the active one and the start of a range", () => {
    expect(toggleRow(new Set([1]), 4)).toEqual({ ids: new Set([1, 4]), anchorId: 4, activeId: 4 });
});

test("takes out a row that is selected, and goes on with the last of the others", () => {
    expect(toggleRow(new Set([1, 4, 2]), 4)).toEqual({ ids: new Set([1, 2]), anchorId: 2, activeId: 2 });
});

test("keeps the only row", () => {
    expect(toggleRow(new Set([1]), 1)).toEqual({ ids: new Set([1]), anchorId: 1, activeId: 1 });
});

test.each([
    ["down", 2, 4, [2, 3, 4]],
    ["up", 4, 2, [2, 3, 4]],
    ["nowhere", 3, 3, [3]],
])("selects every row between two, going %s", (_way, anchorId, id, ids) => {
    expect(selectRange(ROWS, anchorId, id)).toEqual({ ids: new Set(ids), anchorId, activeId: id });
});

test("selects only the row when the other one is not on screen", () => {
    const alone = { ids: new Set([3]), anchorId: 3, activeId: 3 };

    expect(selectRange(ROWS, null, 3)).toEqual(alone);
    expect(selectRange(ROWS, 9, 3)).toEqual(alone);
});

test("leaves out rows that are gone or in a closed object, and orders the others as on screen", () => {
    const root = readJson('{ "host": "x", "size": { "width": 1 }, "tags": ["a"] }').root;
    const [host, size, tags] = getValues(root);
    const [width] = getValues(size);
    const [tag] = getValues(tags);
    const selection = toggleRow(new Set([tag.id, width.id, host.id, -1]), size.id);

    const closed = findShownSelection(root, new Set(), selection);
    const open = findShownSelection(root, new Set([size.id, tags.id]), selection);

    expect([...(closed?.ids ?? [])]).toEqual([host.id, size.id]);
    expect([...(open?.ids ?? [])]).toEqual([host.id, size.id, width.id, tag.id]);
    expect(closed?.countLabel).toBe("2 fields");
    expect(open?.countLabel).toBe("4 rows");
});

test("counts items, and is no selection with fewer than two rows", () => {
    const root = readJson("[1, 2]").root;
    const [first, second] = getValues(root);
    const selection = toggleRow(new Set([first.id]), second.id);

    expect(findShownSelection(root, new Set(), selection)?.countLabel).toBe("2 items");
    expect(findShownSelection(root, new Set(), { ...selection, ids: new Set([second.id, -1]) })).toBeNull();
});

function getValues(value: JsonValue): readonly JsonValue[] {
    let entries: readonly Entry[] = [];
    if (value.kind === "object") {
        entries = value.fields;
    } else if (value.kind === "list") {
        entries = value.items;
    }
    return entries.map((entry) => entry.value);
}
