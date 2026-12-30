import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { JsonValue } from "../document/value";
import { findGroupsToClose, findGroupsToOpen } from "./open-groups";

const ROOT = readJson('{ "a": { "deep": { "x": 1 } }, "b": [1, [2]], "c": 3 }').root;

function getValue(value: JsonValue, ...path: number[]): JsonValue {
    let inner = value;
    for (const index of path) {
        const entries = inner.kind === "group" ? inner.fields : inner.kind === "list" ? inner.items : [];
        inner = entries[index].value;
    }
    return inner;
}

test("opens every group and list, one level after the other", () => {
    const [a, b] = [getValue(ROOT, 0), getValue(ROOT, 1)];
    const ids = [a.id, b.id, getValue(ROOT, 0, 0).id, getValue(ROOT, 1, 1).id];
    expect(findGroupsToOpen(ROOT, 100)).toEqual({ ids, isCutShort: false });
});

test("stops before the form gets too many rows", () => {
    // 3 rows in the root, 1 in a, 2 in b
    const ids = [getValue(ROOT, 0).id, getValue(ROOT, 1).id];
    expect(findGroupsToOpen(ROOT, 6)).toEqual({ ids, isCutShort: true });
    expect(findGroupsToOpen(ROOT, 1)).toEqual({ ids: [], isCutShort: true });
});

test("leaves the rows behind Show more closed", () => {
    const { root } = readJson(`[${Array.from({ length: 1000 }, () => "[1]").join()}]`);
    const { ids, isCutShort } = findGroupsToOpen(root, 1000);
    expect([ids.length, isCutShort]).toEqual([200, false]);
});

test("closes every group and list, and tells which one then holds the selected row", () => {
    const x = getValue(ROOT, 0, 0, 0);
    const { ids, holderId } = findGroupsToClose(ROOT, x.id);
    expect(ids).toHaveLength(4);
    expect(ids).not.toContain(ROOT.id);
    expect(holderId).toBe(getValue(ROOT, 0).id);
});

test("keeps the selection on a row that stays on screen", () => {
    expect(findGroupsToClose(ROOT, getValue(ROOT, 0).id).holderId).toBeUndefined();
    expect(findGroupsToClose(ROOT, getValue(ROOT, 2).id).holderId).toBeUndefined();
    expect(findGroupsToClose(ROOT, null).holderId).toBeUndefined();
});
