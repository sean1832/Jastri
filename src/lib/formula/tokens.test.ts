import { expect, test } from "vitest";
import { fillInValues, readTokens, renameKeys, usesOwnField, writeKey, writeText } from "./tokens";

function findKinds(formula: string): string[] {
    return readTokens(formula).map(({ kind, text }) => `${kind} ${text}`);
}

test("splits a formula into fields, numbers, and signs", () => {
    expect(findKinds(' "unit-price"*2.5 ')).toEqual(['key "unit-price"', "sign *", "number 2.5"]);
    expect(findKinds("größe ^ _2")).toEqual(["key größe", "sign ^", "key _2"]);
});

test("takes a function name for a field without a parenthesis after it", () => {
    expect(findKinds("Round (round)")).toEqual(["function Round", "sign (", "key round", "sign )"]);
});

test("keeps what it does not know", () => {
    expect(findKinds('a & "b')).toEqual(["key a", "unknown &", 'unclosed "b']);
    expect(findKinds("a && 'b")).toEqual(["key a", "unknown &&", "unclosed 'b"]);
    expect(findKinds("Null")).toEqual(["reserved Null"]);
});

test("splits a condition into fields, values, and operators", () => {
    expect(findKinds("a<=2 AND not b!='c d'")).toEqual([
        "key a",
        "sign <=",
        "number 2",
        "word AND",
        "word not",
        "key b",
        "sign !=",
        "text 'c d'",
    ]);
    expect(findKinds("a<b == True")).toEqual(["key a", "sign <", "key b", "sign ==", "boolean True"]);
});

test("reads every written text back", () => {
    for (const content of ["paid", "", "it's", "''", 'say "hi"', "and"]) {
        expect(readTokens(writeText(content))).toMatchObject([{ kind: "text", content }]);
    }
});

test("takes self for the field of the formula, and for a key in quotes", () => {
    expect(findKinds('self + "self"')).toEqual(["self self", "sign +", 'key "self"']);
    expect(usesOwnField("self * 2", "price")).toBe(true);
    expect(usesOwnField("price * 2", "price")).toBe(true);
    expect(usesOwnField('"self" * 2', "price")).toBe(false);
    expect(fillInValues('self * "self"', "price", (key) => (key === "price" ? "-3" : "5"))).toBe("(-3) * 5");
});

test("puts a key in quotes unless it is a plain word", () => {
    expect(["price", "unit-price", "2nd", "", 'a"b', "Not", "self", "sqrt"].map(writeKey)).toEqual([
        "price",
        '"unit-price"',
        '"2nd"',
        '""',
        '"a""b"',
        '"Not"',
        '"self"',
        "sqrt",
    ]);
});

test("reads every written key back", () => {
    for (const key of ["price", "a b", 'say "hi"', "", "and", "null", "parent", "root", "self", "__proto__"]) {
        expect(readTokens(writeKey(key))).toMatchObject([{ kind: "key", key }]);
    }
});

test("renames keys and keeps the rest as typed", () => {
    expect(renameKeys("self + a", new Map([["a", "self"]]))).toBe('self + "self"');
    expect(renameKeys("a  *(b + a)", new Map([["a", "unit price"]]))).toBe('"unit price"  *(b + "unit price")');
    expect(
        renameKeys(
            "a - b",
            new Map([
                ["a", "b"],
                ["b", "a"],
            ]),
        ),
    ).toBe("b - a");
    expect(
        renameKeys(
            "sqrt(a",
            new Map([
                ["a", "c"],
                ["sqrt", "d"],
            ]),
        ),
    ).toBe("sqrt(c");
});
