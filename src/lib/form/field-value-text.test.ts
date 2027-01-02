import { expect, test } from "vitest";
import type { FormulaField } from "../document/results";
import { writeFieldValue, writeItemValues } from "./field-value-text";

test.each([
    ["number", "12.50", "12.50"],
    ["boolean", "true", "true"],
    ["text", "paid", '"paid"'],
    ["text", 'say\n"hi"', '"say ""hi"""'],
    ["text", "", '""'],
    ["text", "x".repeat(40), `"${"x".repeat(40)}"`],
    ["text", "x".repeat(10_000), `"${"x".repeat(40)}..."`],
    ["blank", "", "Blank"],
    ["object", "{3}", "{3}"],
    ["list", "[3]", "[3]"],
] satisfies [FormulaField["kind"], string, string][])("writes a %s field with %j", (kind, text, written) => {
    expect(writeFieldValue({ key: "status", kind, text, isCircular: false })).toBe(written);
});

test("writes the values of the items in a list, cut when they are long", () => {
    const field = { key: "name", kind: "text", isOfItems: true, isCircular: false } as const;
    expect(writeFieldValue({ ...field, text: '"Tea", "Cake"' })).toBe('"Tea", "Cake"');
    expect(writeFieldValue({ ...field, text: "x".repeat(100) })).toBe(`${"x".repeat(40)}...`);
});

test("writes the first filled fields of an item, without the hidden ones", () => {
    const build = (key: string, kind: FormulaField["kind"], text: string): FormulaField => {
        return { key, kind, text, isCircular: false };
    };
    const fields = [
        build("name", "text", "Tea"),
        build("note", "blank", ""),
        build("price", "number", "3"),
        build("isHot", "boolean", "true"),
        build("tags", "list", "[2]"),
        build("size", "text", "L"),
        build("count", "number", "4"),
    ];
    const item: FormulaField = { ...build("0", "object", "{7}"), findFields: () => fields };
    expect(writeItemValues(item)).toBe('name: "Tea", price: 3, isHot: true, tags: [2]');
    expect(writeItemValues(item, ["name", "tags"])).toBe('price: 3, isHot: true, size: "L", count: 4');
});

test("writes an item that is no object as its value", () => {
    expect(writeItemValues({ key: "0", kind: "number", text: "7", isCircular: false })).toBe("7");
});
