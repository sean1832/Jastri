import { expect, test } from "vitest";
import { readJson } from "../document/json";
import { findPlaceAtEdge, findPlaceBeside } from "./insert-place";

const { root: ROOT } = readJson('{ "name": "x", "server": { "port": 1, "host": "y" }, "tags": [] }');
const [NAME, SERVER, TAGS] = ROOT.kind === "object" ? ROOT.fields.map(({ value }) => value) : [];
const [PORT, HOST] = SERVER.kind === "object" ? SERVER.fields.map(({ value }) => value) : [];
const ALL_OPEN = (): boolean => true;
const ALL_CLOSED = (): boolean => false;

test("goes beside a row, in the same object", () => {
    const above = { containerId: ROOT.id, index: 0, rowId: NAME.id, side: "above" };
    expect(findPlaceBeside(ROOT, NAME.id, "above")).toEqual(above);
    const below = { containerId: SERVER.id, index: 2, rowId: HOST.id, side: "below" };
    expect(findPlaceBeside(ROOT, HOST.id, "below")).toEqual(below);
});

test("goes after an object as a whole from its row", () => {
    const after = { containerId: ROOT.id, index: 2, rowId: SERVER.id, side: "below" };
    expect(findPlaceBeside(ROOT, SERVER.id, "below")).toEqual(after);
    expect(findPlaceAtEdge(ROOT, SERVER.id, "below", ALL_CLOSED)).toEqual(after);
});

test("goes first into an open object at the lower edge of its heading", () => {
    const first = { containerId: SERVER.id, index: 0, rowId: PORT.id, side: "above" };
    expect(findPlaceAtEdge(ROOT, SERVER.id, "below", ALL_OPEN)).toEqual(first);
    const before = { containerId: ROOT.id, index: 1, rowId: SERVER.id, side: "above" };
    expect(findPlaceAtEdge(ROOT, SERVER.id, "above", ALL_OPEN)).toEqual(before);
});

test("has no place at the lower edge of an open empty list, beside its Add button", () => {
    expect(findPlaceAtEdge(ROOT, TAGS.id, "below", ALL_OPEN)).toBeUndefined();
    expect(findPlaceAtEdge(ROOT, TAGS.id, "below", ALL_CLOSED)).toMatchObject({ containerId: ROOT.id, index: 3 });
});

test("has no place beside the root and an unknown value", () => {
    expect(findPlaceBeside(ROOT, ROOT.id, "below")).toBeUndefined();
    expect(findPlaceAtEdge(ROOT, -1, "above", ALL_OPEN)).toBeUndefined();
});
