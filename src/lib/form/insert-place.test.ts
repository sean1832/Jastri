import { expect, test } from "vitest";
import { readJson } from "../document/json";
import { findPlaceBeside } from "./insert-place";

const { root: ROOT } = readJson('{ "name": "x", "server": { "port": 1, "host": "y" }, "tags": [] }');
const [NAME, SERVER] = ROOT.kind === "object" ? ROOT.fields.map(({ value }) => value) : [];
const [PORT, HOST] = SERVER.kind === "object" ? SERVER.fields.map(({ value }) => value) : [];

test("goes beside a row, in the same object", () => {
    const above = { containerId: ROOT.id, index: 0, rowId: NAME.id, side: "above" };
    expect(findPlaceBeside(ROOT, NAME.id, "above")).toEqual(above);
    const below = { containerId: SERVER.id, index: 2, rowId: HOST.id, side: "below" };
    expect(findPlaceBeside(ROOT, HOST.id, "below")).toEqual(below);
});

test("goes after an object as a whole from its row", () => {
    const after = { containerId: ROOT.id, index: 2, rowId: SERVER.id, side: "below" };
    expect(findPlaceBeside(ROOT, SERVER.id, "below")).toEqual(after);
});

test("goes first into an object above its first row", () => {
    const first = { containerId: SERVER.id, index: 0, rowId: PORT.id, side: "above" };
    expect(findPlaceBeside(ROOT, PORT.id, "above")).toEqual(first);
});

test("has no place beside the root and an unknown value", () => {
    expect(findPlaceBeside(ROOT, ROOT.id, "below")).toBeUndefined();
    expect(findPlaceBeside(ROOT, -1, "above")).toBeUndefined();
});
