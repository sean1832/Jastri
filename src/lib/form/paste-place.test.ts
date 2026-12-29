import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { GroupValue, JsonValue } from "../document/value";
import { findPlaceAtEnd, findPlaceBelow } from "./paste-place";

function readGroup(text: string): GroupValue {
    const { root } = readJson(text);
    if (root.kind !== "group") {
        throw new Error("Text must hold a group.");
    }
    return root;
}

const ROOT = readGroup('{ "name": "x", "server": { "port": 1, "inner": { "deep": true } }, "tags": [] }');
const [NAME, SERVER, TAGS] = ROOT.fields.map(({ value }) => value);

function findField(group: JsonValue, index: number): JsonValue {
    if (group.kind !== "group") {
        throw new Error("Value must be a group.");
    }
    return group.fields[index].value;
}

function buildIsOpen(...values: JsonValue[]): (id: number) => boolean {
    const ids = new Set([ROOT, ...values].map(({ id }) => id));
    return (id) => ids.has(id);
}

test("goes next to a primitive value and a closed group", () => {
    expect(findPlaceBelow(ROOT, NAME.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 1 });
    expect(findPlaceBelow(ROOT, SERVER.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 2 });
});

test("goes first into an open group or list, even an empty one", () => {
    expect(findPlaceBelow(ROOT, SERVER.id, buildIsOpen(SERVER))).toEqual({ containerId: SERVER.id, index: 0 });
    expect(findPlaceBelow(ROOT, TAGS.id, buildIsOpen(TAGS))).toEqual({ containerId: TAGS.id, index: 0 });
});

test("goes next to the last row of a group", () => {
    const inner = findField(SERVER, 1);
    expect(findPlaceBelow(ROOT, inner.id, buildIsOpen(SERVER))).toEqual({ containerId: SERVER.id, index: 2 });
});

test("goes below the closed group that hides the row", () => {
    const deep = findField(findField(SERVER, 1), 0);
    const inner = findField(SERVER, 1);
    expect(findPlaceBelow(ROOT, deep.id, buildIsOpen(inner))).toEqual({ containerId: inner.id, index: 1 });
    expect(findPlaceBelow(ROOT, deep.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 2 });
});

test("has no place below an unknown row", () => {
    expect(findPlaceBelow(ROOT, -1, buildIsOpen())).toBeUndefined();
});

test("finds the end of a group", () => {
    expect(findPlaceAtEnd(ROOT)).toEqual({ containerId: ROOT.id, index: 3 });
});
