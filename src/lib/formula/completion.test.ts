import { expect, test } from "vitest";
import { findCallAt, findCompletion, findFieldAt, findMatches, isValueMissing } from "./completion";

const NAMES = ["price", "quantity", "unit-price", "shipping cost"];

// `|` is the caret. Gives the part to replace and the typed name
function complete(marked: string): readonly [string, string] | null {
    const caret = marked.indexOf("|");
    const text = marked.replace("|", "");
    const completion = findCompletion(text, caret, NAMES);
    return completion && [text.slice(completion.start, completion.end), completion.query];
}

test.each([
    ["|", "", ""],
    ["price * |", "", ""],
    ["sqrt(|)", "", ""],
    ["pri|", "pri", "pri"],
    ["price * qu|", "qu", "qu"],
    ["pr|ice * 2", "price", "pr"],
    ["price - x|", "x", "x"],
    ["price > qu|", "qu", "qu"],
    ["price > 2 and not qu|", "qu", "qu"],
    ["price == 'qu' or |", "", ""],
])("completes %s", (marked, replaced, query) => {
    expect(complete(marked)).toEqual([replaced, query]);
});

test.each([
    ["2 * unit-pr|", "unit-pr", "unit-pr"],
    ["shipping c|", "shipping c", "shipping c"],
    ['"|"', '""', ""],
    ['"unit-|" * 2', '"unit-"', "unit-"],
    ['"unit-pr|', '"unit-pr', "unit-pr"],
])("completes a key that needs quotes in %s", (marked, replaced, query) => {
    expect(complete(marked)).toEqual([replaced, query]);
});

test.each([
    "price |",
    "price qu|",
    "2|",
    "(price)|",
    "round(price, 2) |",
    "price == 'qu|'",
    "price == 'qu|",
    "price == 'paid'|",
    "true|",
    "price > 2 and not|",
])("offers nothing for %s", (marked) => {
    expect(complete(marked)).toBeNull();
});

test.each([
    ["|", true],
    ["price * |", true],
    ["price * | + 2", true],
    ["sqrt(|)", true],
    ["round(price, |)", true],
    ["price |* 2", false],
    ["price *| 2", false],
    ["price + |-2", false],
    ["price > 2 and | or price", true],
    ["price > 2 and |not price", false],
    ["price + |(2)", false],
    ["price * 2|", false],
])("tells whether a value is missing in %s", (marked, isMissing) => {
    expect(isValueMissing(marked.replace("|", ""), marked.indexOf("|"))).toBe(isMissing);
});

test("puts names that start with the typed text first", () => {
    const choices = NAMES.map((name) => ({ name }));
    expect(findMatches(choices, "PRI").map(({ name }) => name)).toEqual(["price", "unit-price"]);
    expect(findMatches(choices, "")).toEqual(choices);
});

test("finds the field at the caret", () => {
    const text = 'sqrt(price) * "unit-price"';
    expect(findFieldAt(text, 7)).toMatchObject({ key: "price" });
    expect(findFieldAt(text, text.length)).toMatchObject({ key: "unit-price", start: 14 });
    expect(findFieldAt(text, 2)).toBeUndefined();
    expect(findFieldAt("2 * self", 5)).toMatchObject({ kind: "self", start: 4 });
});

test.each([
    ["2 * round(|", "round", 0],
    ["round(price|, 2)", "round", 0],
    ["round(price,| 2)", "round", 1],
    ["round(price, 2, |)", "round", 2],
    ["round(sqrt(|), 2)", "sqrt", 0],
    ["round(sqrt(4), |2)", "round", 1],
    ["round((price + |1), 2)", "round", 0],
])("finds the argument at the caret in %s", (marked, name, argumentIndex) => {
    const caret = marked.indexOf("|");
    expect(findCallAt(marked.replace("|", ""), caret)).toMatchObject({ definition: { name }, argumentIndex });
});

test("counts the arguments up to the end of the function", () => {
    const text = "2 + if(a, round(b, 2), c, d, e) + f";
    expect(findCallAt(text, text.indexOf("c,"))).toMatchObject({ argumentIndex: 2, argumentCount: 5 });
    expect(findCallAt(text, text.indexOf("2)"))).toMatchObject({ argumentIndex: 1, argumentCount: 2 });
    expect(findCallAt("if(a, ", 6)).toMatchObject({ argumentIndex: 1, argumentCount: 2 });
});

test.each(["|round(1)", "round|(1)", "round(1)|", "(price |)", "round |"])("finds no function around %s", (marked) => {
    expect(findCallAt(marked.replace("|", ""), marked.indexOf("|"))).toBeNull();
});
