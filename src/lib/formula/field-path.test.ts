import { expect, test } from "vitest";
import {
    fillInValues,
    findFieldReferences,
    namePath,
    renameKeys,
    replaceLookupTexts,
    usesOwnField,
    writePath,
} from "./field-path";
import { readTokens } from "./tokens";

// by the path without braces
function renameFields(formula: string, newKeys: Readonly<Record<string, string>>): string {
    return renameKeys(formula, (path) => newKeys[namePath(path)]);
}

function findPaths(formula: string): readonly string[] {
    return findFieldReferences(readTokens(formula), "total").map(({ path }) => writePath(path));
}

test("reads the path of each field", () => {
    expect(findPaths("size.width * {a.b} + size . {unit-price}.x")).toEqual([
        "size.width",
        "{a.b}",
        "size.{unit-price}.x",
    ]);
    expect(findPaths("self + a.")).toEqual(["total", "a"]);
    expect(usesOwnField("total.width * 2", "total")).toBe(true);
    expect(usesOwnField("size.total * 2", "total")).toBe(false);
});

test("puts a value in the place of a whole path", () => {
    const values = new Map([["size.width", "-2"]]);
    expect(fillInValues("size.width * width", "total", (path) => values.get(namePath(path)))).toBe("(-2) * width");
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

test("reads items of a list and the fields in their lookups", () => {
    expect(findPaths("lines[0].price + scores[ -1 ]")).toEqual(["lines[0].price", "scores[-1]"]);
    expect(findPaths('lines[name:"Tea",{unit-price}:2.5 , isPaid: TRUE].price')).toEqual([
        'lines[name: "Tea", {unit-price}: 2.5, isPaid: true].price',
        "lines.name",
        "lines.{unit-price}",
        "lines.isPaid",
    ]);
    expect(findPaths("a[b: c[0].d].e[1]")).toEqual(["a[b: c[0].d].e[1]", "a.b", "c[0].d"]);
});

test("reads a reference up to the first mistake in its brackets", () => {
    expect(findPaths("lines[")).toEqual(["lines"]);
    expect(findPaths("lines[name: ")).toEqual(["lines", "lines.name"]);
    expect(findPaths("lines[1.5].price")).toEqual(["lines"]);
    expect(findPaths('lines[name: "Tea" * price')).toEqual(["lines", "lines.name", "price"]);
});

test("renames keys in and around a lookup", () => {
    const formula = "lines[name: drink].price + drink + name";
    expect(renameFields(formula, { drink: "my drink" })).toBe("lines[name: {my drink}].price + {my drink} + name");
    expect(renameFields(formula, { "lines.name": "title" })).toBe("lines[title: drink].price + drink + name");
    expect(renameFields(formula, { lines: "rows", "lines[name: drink].price": "cost" })).toBe(
        "rows[name: drink].cost + drink + name",
    );
});

test("changes the texts of a lookup and nothing else", () => {
    const formula = "lines[name:'Tea', size: 'L', id: 2, color: paint].price == 'Tea'";
    const texts = new Map([
        ["name", 'Earl "Grey"'],
        ["size", "L"],
        ["id", "3"],
        ["color", "red"],
    ]);
    expect(replaceLookupTexts(formula, () => texts)).toBe(
        `lines[name:"Earl ""Grey""", size: 'L', id: 2, color: paint].price == 'Tea'`,
    );
});

test("puts a value in the place of an item, and not in its lookup", () => {
    const formula = "lines[name: drink].price * drink";
    expect(fillInValues(formula, "total", (path) => (path.length === 1 ? undefined : "3.5"))).toBe("3.5 * drink");
    expect(fillInValues("lines[name: drink] + drink", "total", ([key]) => (key === "drink" ? "2" : undefined))).toBe(
        "lines[name: drink] + 2",
    );
    expect(usesOwnField("lines[name: drink].price", "drink")).toBe(true);
    expect(usesOwnField("lines[name: drink].price", "name")).toBe(false);
});
