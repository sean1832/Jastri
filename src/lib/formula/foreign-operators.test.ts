import { expect, test } from "vitest";
import { findOperatorChange } from "./foreign-operators";

// as if the user typed one letter after the other
function type(letters: string): string {
    let text = "";
    for (const letter of letters) {
        const change = findOperatorChange(text, text.length, letter);
        text = (change === undefined ? text : text.slice(0, change.start) + change.insert) + letter;
    }
    return text;
}

test.each([
    ["a = b", "a == b"],
    ["a=b", "a==b"],
    ["a <> 2", "a != 2"],
    ["a && b || c", "a and b or c"],
    ["a&&b||c", "a and b or c"],
    ["!a", "not a"],
    ["!(a && !b)", "not (a and not b)"],
    ["if(!a, 1, 2)", "if(not a, 1, 2)"],
    ["a && ! b", "a and not b"],
    ["(a)&&(b)", "(a) and (b)"],
])("turns %s into %s", (typed, text) => {
    expect(type(typed)).toBe(text);
});

test.each([
    "a == b",
    "a != b",
    "a!=b",
    "a <= b and c >= d",
    "a < b",
    "a & b",
    "a | b",
    "a ! b",
    "= a * 2",
    "a == 'x = y && !z '",
    'a == "x = y && !z "',
    "a * {x = y} ",
])("leaves %s as it is", (typed) => {
    expect(type(typed)).toBe(typed);
});

test("waits for the next character", () => {
    expect(type("a =")).toBe("a =");
    expect(type("a &&")).toBe("a &&");
});
