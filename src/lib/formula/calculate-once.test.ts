import { expect, test } from "vitest";
import { calculateOnce } from "./calculate-once";

// number, or the messages of the mistakes
function calculate(text: string, number: number | null = 16): number | string {
    const result = calculateOnce(text, number, "unit-price");
    return result.kind === "number" ? result.number : result.mistakes.map(({ message }) => message).join(" ");
}

test.each([
    ["12 * 4 + 2", 50],
    ["sqrt(value)", 4],
    ['"unit-price" * 1.1', 17.6],
    ["value - value / 2", 8],
])("calculates %s from the number in the box", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test("needs a number only when the calculation uses it", () => {
    expect(calculate("2 + 3", null)).toBe(5);
    expect(calculate("value + 3", null)).toBe("'value' must be filled in.");
});

test.each([
    ["price * 2", "'price' must be 'value', the number in this box."],
    ["constructor", "'constructor' must be 'value', the number in this box."],
    ["sqrt", "'sqrt' must have parentheses, such as sqrt(16)."],
    ["12 *", "Formula must end with a field or a number."],
    ["value / 0", "'0' must not be 0, as nothing can be divided by it."],
])("says what is wrong with %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});
