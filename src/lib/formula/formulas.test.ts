import { expect, test } from "vitest";
import type { FieldValue } from "./calculation";
import { calculateFormula, findDependentKeys, readFormulas } from "./formulas";
import { readTokens } from "./tokens";

const VALUES: ReadonlyMap<string, FieldValue> = new Map<string, FieldValue>([
    ["price", { kind: "number", number: 12.5 }],
    ["quantity", { kind: "number", number: 3 }],
    ["unit-price", { kind: "number", number: 2 }],
    ["zero", { kind: "number", number: 0 }],
    ["debt", { kind: "number", number: -5 }],
    ["discount", { kind: "blank" }],
    ["name", { kind: "other" }],
]);

// number, or the message of the only mistake
function calculate(text: string): number | string {
    const [formula] = readFormulas(new Map([["total", text]]));
    const result = calculateFormula(formula, (key) => VALUES.get(key));
    return result.kind === "number" ? result.number : result.mistakes.map(({ message }) => message).join(" ");
}

// parts of the formula that the mistakes are at. Undefined for the whole formula
function findMistakeParts(text: string): readonly (string | undefined)[] {
    const [formula] = readFormulas(new Map([["total", text]]));
    const result = calculateFormula(formula, (key) => VALUES.get(key));
    if (result.kind === "number") {
        return [];
    }
    const tokens = readTokens(text);
    return result.mistakes.map(({ span }) => span && text.slice(tokens[span.first].start, tokens[span.last].end));
}

function readChain(length: number, buildFormula: (previousKey: string) => string): ReadonlyMap<string, string> {
    const texts = new Map<string, string>();
    for (let i = length; i > 0; i--) {
        texts.set(`f${i}`, buildFormula(`f${i - 1}`)); // the last one first, so the order has to change
    }
    return texts;
}

test.each([
    ["price * quantity", 37.5],
    ['"unit-price" * quantity', 6],
    ["2 + 3 * 4", 14],
    ["(2 + 3) * 4", 20],
    ["10 - 4 - 3", 3],
    ["12 / 3 / 2", 2],
    ["-2 ^ 2", -4],
    ["2 ^ 3 ^ 2", 512],
    ["2 ^ -1", 0.5],
    ["2 - -3", 5],
    ["sqrt(quantity ^ 2 + 4 ^ 2)", 5],
    ["Sqrt (16)", 4],
])("calculates %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["round(2.5)", 3],
    ["round(-2.5)", -3],
    ["round(1.005, 2)", 1.01],
    ["round(price * 0.1, 1)", 1.3],
    ["round(2 ^ 60, 2)", 1152921504606850000],
])("rounds halves away from zero in %s", (text, result) => {
    expect(calculate(text)).toBeCloseTo(result, 10);
});

test("rounds off floating-point errors", () => {
    expect(calculate("0.1 + 0.2")).toBe(0.3);
    expect(calculate("0.1 + 0.2 - 0.3")).toBe(0);
    expect(calculate("sqrt(0.3 - 0.1 - 0.2)")).toBe(0);
    expect(calculate("1.1 * 3")).toBe(3.3);
    expect(calculate("1 - 0.000000000001")).toBe(0.999999999999);
});

test.each([
    ["", "Formula must end with a field or a number."],
    ["price *", "Formula must end with a field or a number."],
    ["* price", "Formula must have a field or a number before '*'."],
    ["price quantity", "Formula must have an operator before 'quantity'."],
    ["(price", "Formula must close its parenthesis."],
    ["price)", "Formula must open its parenthesis."],
    ["1,5 * price", "Formula must have a comma only in a function, and a point in a number."],
    ['"price', "Formula must close its quote."],
    ["price % 2", "Formula must not contain '%'."],
    ["price > 2", "Formula must not contain '>'."],
    ["sum(price)", "'sum' must be a function to be before '(', such as sqrt."],
    ["not * 2", "'not' must be in double quotes to name a field."],
    ["sqrt(1, 2)", "'sqrt' must have the form sqrt(x), such as sqrt(16)."],
    ["round(1, 2, 3)", "'round' must have the form round(number, decimals = 0), such as round(total, 2)."],
])("says what is wrong with %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["price * size", "'size' must be a field of this object."],
    ["price * round", "'round' must have parentheses, such as round(total, 2)."],
    ["price - discount", "'discount' must be filled in."],
    ["price * name", "'name' must be a number."],
    ["price / zero", "'zero' must not be 0, as nothing can be divided by it."],
    ["price / (quantity - 3)", "'(quantity - 3)' must not be 0, as nothing can be divided by it."],
    ["sqrt(debt)", "'debt' must be 0 or more for sqrt."],
    ["debt ^ 0.5", "'debt' must be 0 or more for a power that is no integer."],
    ["zero ^ -1", "'zero' must not be 0 for a negative power."],
    ["round(price, 1.5)", "'1.5' must be an integer in [0, 15] for round."],
    ["10 ^ 400", "Result must be a smaller number."],
])("says which value does not fit in %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["price *", "*"],
    ["* price", "*"],
    ["price quantity", "quantity"],
    ["2 * (price", "("],
    ["price)", ")"],
    ["1,5 * price", ","],
    ["2 * sum(price)", "sum"],
    ["2 + sqrt(1, 2)", "sqrt(1,"],
    ["price * size", "size"],
    ["price / (quantity - 3)", "(quantity - 3)"],
    ["1 + sqrt(debt * 2)", "debt * 2"],
    ["round(price, 1.5)", "1.5"],
    ["1 + total", "total"],
    ["", undefined],
])("tells the part with the mistake in %s", (text, part) => {
    expect(findMistakeParts(text)).toEqual([part]);
});

test.each([
    ["sqrt(total) * pric", ["total", "pric"]],
    ["size + size", ["size", "size"]],
    ["round(size, 1.5) - discount", ["size", "1.5", "discount"]],
    ["sqrt(debt) + price / zero", ["debt", "zero"]],
    ["1 / (zero * size) + name", ["size", "name"]], // nothing about a division by what is unknown
    ["(1 / zero) ^ 0.5 + sqrt(1 / zero)", ["zero", "zero"]],
    ["size + price *", ["*"]], // the rest of a formula that cannot be read is a guess
])("tells every mistake in %s that does not follow from another", (text, parts) => {
    expect(findMistakeParts(text)).toEqual(parts);
});

test("takes at most 10 levels of parentheses and 2000 characters", () => {
    expect(calculate(`${"(".repeat(10)}1${")".repeat(10)}`)).toBe(1);
    expect(calculate(`${"sqrt(".repeat(11)}1${")".repeat(11)}`)).toBe(
        "Formula must have at most 10 levels of parentheses, so move a part to another field.",
    );
    expect(calculate(`1${"+1".repeat(999)}`)).toBe(1000);
    expect(calculate(`1${"+1".repeat(1000)}`)).toBe("Formula must have at most 2000 characters.");
    expect(calculate(`${"-".repeat(1998)}1`)).toBe(1);
});

test("never finds a field that is not in the object", () => {
    for (const key of ["__proto__", "constructor", "toString"]) {
        expect(calculate(key)).toBe(`'${key}' must be a field of this object.`);
    }
});

test("puts each formula after the ones that it uses", () => {
    const texts = new Map([
        ["total", "net + tax"],
        ["tax", "net * 0.1"],
        ["net", "price * quantity"],
    ]);
    expect(readFormulas(texts).map(({ key }) => key)).toEqual(["net", "tax", "total"]);
});

test("finds formulas that use each other, and not the ones that use those", () => {
    const texts = new Map([
        ["a", "b"],
        ["b", "a + 1"],
        ["c", "a"],
        ["d", "d"],
        ["e", "self + a"],
    ]);
    const messages = readFormulas(texts).map((formula) => {
        const result = calculateFormula(formula, () => ({ kind: "number", number: 1 }));
        return [formula.key, result.kind === "number" ? "" : result.mistakes.map(({ message }) => message).join(" ")];
    });
    expect(Object.fromEntries(messages)).toEqual({
        a: "'b' must not be used, as it depends on 'a'.",
        b: "'a' must not be used, as it depends on 'b'.",
        c: "",
        d: "'d' must not be used in its own formula.",
        e: "'self' must not be used in a saved formula.",
    });
});

test("finds every formula that leads back to a field", () => {
    const texts = new Map([
        ["net", "price * quantity"],
        ["tax", "net * 0.1"],
        ["total", "net + tax"],
        ["share", "price / 2"],
        ["a", "b + price"],
        ["b", "a"],
    ]);
    const formulas = readFormulas(texts);
    expect([...findDependentKeys(formulas, "net")].sort()).toEqual(["net", "tax", "total"]);
    expect([...findDependentKeys(formulas, "total")]).toEqual(["total"]);
    expect([...findDependentKeys(formulas, "price")].sort()).toEqual([
        "a",
        "b",
        "net",
        "price",
        "share",
        "tax",
        "total",
    ]);
    expect(findDependentKeys(readFormulas(readChain(10_000, (previousKey) => previousKey)), "f1").size).toBe(10_000);
});

test("orders 1000 formulas that each use the one before twice, and a chain of 10000", () => {
    const twice = readFormulas(readChain(1000, (previousKey) => `${previousKey} + ${previousKey}`));
    expect(twice.map(({ key }) => key).slice(0, 2)).toEqual(["f1", "f2"]);
    const chain = readFormulas(readChain(10_000, (previousKey) => `${previousKey} + 1`));
    expect(chain.at(-1)?.key).toBe("f10000");
});

test("finds a circle of 5000 formulas", () => {
    const texts = new Map(readChain(5000, (previousKey) => previousKey)).set("f0", "f5000");
    expect(readFormulas(texts).every(({ circularKeys }) => circularKeys.size === 1)).toBe(true);
});
