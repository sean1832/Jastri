import { expect, test } from "vitest";
import { fillInValues, findFieldReferences, readTokens, renameKeys, usesOwnField, writeKey, writeText } from "./tokens";

function renameFields(formula: string, newKeys: Readonly<Record<string, string>>): string {
    return renameKeys(formula, (path) => newKeys[path.join(".")]);
}

function findPaths(formula: string): readonly string[][] {
    return findFieldReferences(readTokens(formula), "total").map(({ path }) => [...path]);
}

function findKinds(formula: string): string[] {
    return readTokens(formula).map(({ kind, text }) => `${kind} ${text}`);
}

test("splits a formula into fields, numbers, and signs", () => {
    expect(findKinds(" {unit-price}*2.5 ")).toEqual(["key {unit-price}", "sign *", "number 2.5"]);
    expect(findKinds("größe ^ _2")).toEqual(["key größe", "sign ^", "key _2"]);
});

test("takes a function name for a field without a parenthesis after it", () => {
    expect(findKinds("Round (round)")).toEqual(["function Round", "sign (", "key round", "sign )"]);
});

test("keeps what it does not know", () => {
    expect(findKinds('a & "b')).toEqual(["key a", "unknown &", 'unclosed "b']);
    expect(findKinds("a && 'b")).toEqual(["key a", "unknown &&", "unclosed 'b"]);
    expect(findKinds("a * {b")).toEqual(["key a", "sign *", "unclosed {b"]);
    expect(findKinds("a[2]")).toEqual(["key a", "unknown [", "number 2", "unknown ]"]);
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
    for (const content of ["paid", "", "it's", "''", 'say "hi"', '"', "{a}", "and"]) {
        expect(readTokens(writeText(content))).toMatchObject([{ kind: "text", content }]);
    }
});

test.each([
    ['"paid"', "paid"],
    ["'paid'", "paid"],
    ['"it\'s"', "it's"],
    [`'say "hi"'`, 'say "hi"'],
    ["'it''s'", "it's"],
    ['"say ""hi"""', 'say "hi"'],
    [`"two ''"`, "two ''"],
])("reads the text %s in either quotes", (written, content) => {
    expect(readTokens(written)).toMatchObject([{ kind: "text", content }]);
});

test("takes self for the field of the formula, and for a key in braces", () => {
    expect(findKinds("self + {self}")).toEqual(["self self", "sign +", "key {self}"]);
    expect(usesOwnField("self * 2", "price")).toBe(true);
    expect(usesOwnField("price * 2", "price")).toBe(true);
    expect(usesOwnField("{self} * 2", "price")).toBe(false);
    expect(fillInValues("self * {self}", "price", ([key]) => (key === "price" ? "-3" : "5"))).toBe("(-3) * 5");
});

test("reads the path of each field", () => {
    expect(findKinds("size.width*2.5")).toEqual(["key size", "dot .", "key width", "sign *", "number 2.5"]);
    expect(findPaths("size.width * {a.b} + size . {unit-price}.x")).toEqual([
        ["size", "width"],
        ["a.b"],
        ["size", "unit-price", "x"],
    ]);
    expect(findPaths("self + a.")).toEqual([["total"], ["a"]]);
    expect(usesOwnField("total.width * 2", "total")).toBe(true);
    expect(usesOwnField("size.total * 2", "total")).toBe(false);
});

test("puts a value in the place of a whole path", () => {
    const values = new Map([["size.width", "-2"]]);
    expect(fillInValues("size.width * width", "total", (path) => values.get(path.join(".")))).toBe("(-2) * width");
});

test("puts a key in braces unless it is a plain word", () => {
    expect(["price", "unit-price", "2nd", "", "a{0}", "Not", "self", "sqrt"].map(writeKey)).toEqual([
        "price",
        "{unit-price}",
        "{2nd}",
        "{}",
        "{a{0}}}",
        "{Not}",
        "{self}",
        "sqrt",
    ]);
});

test("reads every written key back", () => {
    for (const key of [
        "price",
        "a b",
        'say "hi"',
        "",
        "a{0}",
        "}",
        "{",
        "a[0]",
        "and",
        "null",
        "parent",
        "root",
        "self",
        "__proto__",
    ]) {
        expect(readTokens(writeKey(key))).toMatchObject([{ kind: "key", key }]);
    }
});

test("renames keys and keeps the rest as typed", () => {
    expect(renameFields("self + a", { a: "self" })).toBe("self + {self}");
    expect(renameFields("a  *(b + a)", { a: "unit price" })).toBe("{unit price}  *(b + {unit price})");
    expect(renameFields("a - b", { a: "b", b: "a" })).toBe("b - a");
    expect(renameFields("sqrt(a", { a: "c", sqrt: "d" })).toBe("sqrt(c");
});

test("renames one key of a path", () => {
    expect(renameFields("size.width * width", { "size.width": "unit-width" })).toBe("size.{unit-width} * width");
    expect(renameFields("size . width * width", { size: "box" })).toBe("box . width * width");
    expect(renameFields("size.width", { size: "box", "size.width": "depth" })).toBe("box.depth");
});
