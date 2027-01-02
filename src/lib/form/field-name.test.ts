import { expect, test } from "vitest";
import { readJson } from "../document/json";
import type { Field, ObjectValue } from "../document/value";
import { buildNewName, buildNewNames, findNameProblem, findTakenNameProblem } from "./field-name";

function readObject(text: string): ObjectValue {
    const { root } = readJson(text);
    if (root.kind !== "object") {
        throw new Error("Text must hold an object.");
    }
    return root;
}

const OBJECT = readObject('{ "name": "Tee", "price": 39 }');
const NAME_FIELD: Field = OBJECT.fields[0];

test("accepts a new name and the current one", () => {
    expect(findNameProblem("title", NAME_FIELD, OBJECT)).toBeNull();
    expect(findNameProblem("name", NAME_FIELD, OBJECT)).toBeNull();
});

test("tells upper and lower case apart", () => {
    expect(findNameProblem("Price", NAME_FIELD, OBJECT)).toBeNull();
});

test("refuses an empty name", () => {
    expect(findNameProblem("", NAME_FIELD, OBJECT)).toBe("Name must have a value.");
});

test("refuses the name of another field", () => {
    expect(findNameProblem("price", NAME_FIELD, OBJECT)).toBe("Name must be unique in its object.");
});

test("numbers a new name when it is taken", () => {
    expect(buildNewName(OBJECT)).toBe("new_field");
    expect(buildNewName(readObject('{ "new_field": 1, "new_field_2": 2 }'))).toBe("new_field_3");
    expect(buildNewName(OBJECT, "price")).toBe("price_2");
});

test("gives several new fields names that differ from each other too", () => {
    expect(buildNewNames(OBJECT, ["price", "size", "size"])).toEqual(["price_2", "size", "size_2"]);
});

test("rejects an empty name and a taken one among known names", () => {
    const takenNames = new Set(["price"]);
    expect(findTakenNameProblem("cost", takenNames)).toBeNull();
    expect(findTakenNameProblem("", takenNames)).toBe("Name must have a value.");
    expect(findTakenNameProblem("price", takenNames)).toBe("Name must be unique in its object.");
});
