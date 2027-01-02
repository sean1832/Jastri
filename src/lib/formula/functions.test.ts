import { expect, test } from "vitest";
import type { FieldValue } from "./calculation";
import { calculateFormula, readFormulas } from "./formulas";
import { describeArguments, findFunction, FUNCTIONS, IF_FUNCTION, writeArguments } from "./functions";

// every function, so that a new one is tested too
const CASES = FUNCTIONS.map((definition) => ({ ...definition, definition }));
const NUMBER_CASES = FUNCTIONS.filter((definition) => definition.kind === "number");

test.each(CASES)("finds $name by its name in any case", ({ name, definition }) => {
    expect(findFunction(name)).toBe(definition);
    expect(findFunction(name.toUpperCase())).toBe(definition);
});

test.each(CASES)("calculates the example of $name", ({ example }) => {
    const [formula] = readFormulas(new Map([["result", example]]));
    const number: FieldValue = { kind: "number", number: 4 };
    const line: FieldValue = { kind: "object", findValue: () => number };
    const list: FieldValue = { kind: "list", findItems: () => [line, line] };
    const findValue = (key: string): FieldValue => (key === "lines" ? list : number);
    expect(calculateFormula(formula, findValue)).toMatchObject({ kind: "number" });
});

test.each(NUMBER_CASES)("gives $name one number for each parameter", ({ parameters, calculate }) => {
    expect(calculate).toHaveLength(parameters.length);
});

test.each(NUMBER_CASES)("lets only the last arguments of $name be left out", ({ parameters }) => {
    const neededParameters = parameters.filter(({ defaultValue }) => defaultValue === undefined);
    expect(parameters.slice(0, neededParameters.length)).toEqual(neededParameters);
});

test.each(NUMBER_CASES)("accepts the default values of $name", ({ parameters }) => {
    for (const { type, defaultValue } of parameters) {
        expect(defaultValue === undefined || type.accepts(defaultValue)).toBe(true);
    }
});

test("shows a condition and a result for every two arguments of an if", () => {
    expect(findFunction("If")).toBe(IF_FUNCTION);
    expect(writeArguments(IF_FUNCTION)).toBe("(condition, result, else = blank)");
    const counts = [1, 2, 3, 4, 5, 6].map((count) => describeArguments(IF_FUNCTION, count).length);
    expect(counts).toEqual([3, 3, 3, 5, 5, 7]);
});

test.each(["constructor", "__proto__", "total"])("finds no function named %s", (name) => {
    expect(findFunction(name)).toBeUndefined();
});
