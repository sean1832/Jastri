import { expect, test } from "vitest";
import type { FormulaField } from "../document/results";
import { writeFieldValue } from "./field-value-text";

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
