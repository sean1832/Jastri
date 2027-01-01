import { expect, test } from "vitest";
import { calculateFormula, readFormulas } from "./formulas";
import { findFunction, FUNCTIONS } from "./functions";

// every function, so that a new one is tested too
const CASES = FUNCTIONS.map((definition) => ({ ...definition, definition }));

test.each(CASES)("finds $name by its name in any case", ({ name, definition }) => {
    expect(findFunction(name)).toBe(definition);
    expect(findFunction(name.toUpperCase())).toBe(definition);
});

test.each(CASES)("calculates the example of $name", ({ example }) => {
    const [formula] = readFormulas(new Map([["result", example]]));
    expect(calculateFormula(formula, () => ({ kind: "number", number: 4 }))).toMatchObject({ kind: "number" });
});

test.each(CASES)("gives $name one number for each parameter", ({ parameters, calculate }) => {
    expect(calculate).toHaveLength(parameters.length);
});

test.each(CASES)("lets only the last arguments of $name be left out", ({ parameters }) => {
    const neededParameters = parameters.filter(({ defaultValue }) => defaultValue === undefined);
    expect(parameters.slice(0, neededParameters.length)).toEqual(neededParameters);
});

test.each(CASES)("accepts the default values of $name", ({ parameters }) => {
    for (const { type, defaultValue } of parameters) {
        expect(defaultValue === undefined || type.accepts(defaultValue)).toBe(true);
    }
});

test.each(["constructor", "__proto__", "sum"])("finds no function named %s", (name) => {
    expect(findFunction(name)).toBeUndefined();
});
