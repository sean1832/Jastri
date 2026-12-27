import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Field, GroupValue } from "../document/value";
import { findNameProblem } from "./field-name";

function readGroup(text: string): GroupValue {
    const { root } = readJson(text);
    if (root.kind !== "group") {
        throw new Error("Text must hold a group.");
    }
    return root;
}

const GROUP = readGroup('{ "name": "Tee", "price": 39 }');
const NAME_FIELD: Field = GROUP.fields[0];

test("accepts a new name and the current one", () => {
    expect(findNameProblem("title", NAME_FIELD, GROUP)).toBeNull();
    expect(findNameProblem("name", NAME_FIELD, GROUP)).toBeNull();
});

test("tells upper and lower case apart", () => {
    expect(findNameProblem("Price", NAME_FIELD, GROUP)).toBeNull();
});

test("refuses an empty name", () => {
    expect(findNameProblem("", NAME_FIELD, GROUP)).toBe("Name must have a value.");
});

test("refuses the name of another field", () => {
    expect(findNameProblem("price", NAME_FIELD, GROUP)).toBe("Name must be unique in its group.");
});
