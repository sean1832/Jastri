import { expect, test } from "vitest";
import { calculateOnce } from "./calculate-once";
import { writeResult } from "./calculation";
import type { FieldValue } from "./field-value";

// result, or the messages of the mistakes
function calculate(text: string, number: number | null = 16): number | string {
    const result = calculateOnce(text, number, "unit-price");
    if (result.kind === "mistakes") {
        return result.mistakes.map(({ message }) => message).join(" ");
    }
    return result.kind === "number" ? result.number : writeResult(result);
}

test.each([
    ["12 * 4 + 2", 50],
    ["sqrt(self)", 4],
    ["{unit-price} * 1.1", 17.6],
    ["self - SELF / 2", 8],
    ["if(self > 10, 10, self)", 10],
])("calculates %s from the number in the box", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test("takes a calculation without the number when there is no single one, and explains why `self` has no value", () => {
    const message = "'self' must be one number.";
    expect(calculateOnce("3 * 4", { kind: "unusable", message }, "price")).toEqual({ kind: "number", number: 12 });
    expect(calculateOnce("self * 4", { kind: "unusable", message }, "price")).toMatchObject({
        kind: "mistakes",
        mistakes: [{ message }],
    });
});

test("uses the fields beside the number, and its own name for the number in the box", () => {
    const fields = new Map<string, FieldValue>([
        ["quantity", { kind: "number", number: 99 }],
        ["discount", { kind: "number", number: 3 }],
        ["tax", { kind: "blank" }],
    ]);
    const findValue = (key: string): FieldValue | undefined => fields.get(key);
    expect(calculateOnce("quantity * 2 + discount", 4, "quantity", findValue)).toEqual({ kind: "number", number: 11 });
    expect(calculateOnce("self + 1", 4, "quantity", findValue)).toEqual({ kind: "number", number: 5 });
    expect(calculateOnce("tax + price", 4, "quantity", findValue)).toMatchObject({
        mistakes: [{ message: "'tax' must be filled in." }, { message: "'price' must be a field of this object." }],
    });
    fields.set("self", { kind: "number", number: 50 });
    expect(calculateOnce("{self} + self", 4, "quantity", findValue)).toEqual({ kind: "number", number: 54 });
});

test("needs a number only when the calculation uses it", () => {
    expect(calculate("2 + 3", null)).toBe(5);
    expect(calculate("self + 3", null)).toBe("'self' must be filled in.");
});

test.each([
    ["price * 2", "'price' must be 'self', the number in this box."],
    ["constructor", "'constructor' must be 'self', the number in this box."],
    ["sqrt", "'sqrt' must have parentheses, such as sqrt(16)."],
    ["12 *", "Formula must end with a field or a value."],
    ["self > 2", "Formula must give a number."],
    ["if(self > 20, 20)", "Formula must give a number."],
    ["self / 0", "'0' must not be 0, as nothing can be divided by it."],
])("says what is wrong with %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});
