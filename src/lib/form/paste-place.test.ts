import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { JsonValue, ObjectValue } from "../document/value";
import { findPlaceAtEnd, findPlaceBelow } from "./paste-place";

function readObject(text: string): ObjectValue {
    const { root } = readJson(text);
    if (root.kind !== "object") {
        throw new Error("Text must hold an object.");
    }
    return root;
}

const ROOT = readObject('{ "name": "x", "server": { "port": 1, "inner": { "deep": true } }, "tags": [] }');
const [NAME, SERVER, TAGS] = ROOT.fields.map(({ value }) => value);

function findField(object: JsonValue, index: number): JsonValue {
    if (object.kind !== "object") {
        throw new Error("Value must be an object.");
    }
    return object.fields[index].value;
}

function buildIsOpen(...values: JsonValue[]): (id: number) => boolean {
    const ids = new Set([ROOT, ...values].map(({ id }) => id));
    return (id) => ids.has(id);
}

test("goes next to a primitive value and a closed object", () => {
    expect(findPlaceBelow(ROOT, NAME.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 1 });
    expect(findPlaceBelow(ROOT, SERVER.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 2 });
});

test("goes first into an open object or list, even an empty one", () => {
    expect(findPlaceBelow(ROOT, SERVER.id, buildIsOpen(SERVER))).toEqual({ containerId: SERVER.id, index: 0 });
    expect(findPlaceBelow(ROOT, TAGS.id, buildIsOpen(TAGS))).toEqual({ containerId: TAGS.id, index: 0 });
});

test("goes next to the last row of an object", () => {
    const inner = findField(SERVER, 1);
    expect(findPlaceBelow(ROOT, inner.id, buildIsOpen(SERVER))).toEqual({ containerId: SERVER.id, index: 2 });
});

test("goes below the closed object that hides the row", () => {
    const deep = findField(findField(SERVER, 1), 0);
    const inner = findField(SERVER, 1);
    expect(findPlaceBelow(ROOT, deep.id, buildIsOpen(inner))).toEqual({ containerId: inner.id, index: 1 });
    expect(findPlaceBelow(ROOT, deep.id, buildIsOpen())).toEqual({ containerId: ROOT.id, index: 2 });
});

test("has no place below an unknown row", () => {
    expect(findPlaceBelow(ROOT, -1, buildIsOpen())).toBeUndefined();
});

test("finds the end of an object", () => {
    expect(findPlaceAtEnd(ROOT)).toEqual({ containerId: ROOT.id, index: 3 });
});
