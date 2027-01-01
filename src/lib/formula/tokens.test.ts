import { expect, test } from "vitest";
import { readTokens, renameKeys, writeKey } from "./tokens";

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
    expect(findKinds("TRUE")).toEqual(["reserved TRUE"]);
});

test("puts a key in quotes unless it is a plain word", () => {
    expect(["price", "unit-price", "2nd", "", 'a"b', "Not", "sqrt"].map(writeKey)).toEqual([
        "price",
        '"unit-price"',
        '"2nd"',
        '""',
        '"a""b"',
        '"Not"',
        "sqrt",
    ]);
});

test("reads every written key back", () => {
    for (const key of ["price", "a b", 'say "hi"', "", "and", "__proto__"]) {
        expect(readTokens(writeKey(key))).toMatchObject([{ kind: "key", key }]);
    }
});

test("renames keys and keeps the rest as typed", () => {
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
