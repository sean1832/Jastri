import { calculate } from "./calculation";
import type { FormulaResult } from "./calculation";
import type { FieldValue, FindFieldValue, UnusableValue } from "./field-value";
import { readFormulaText } from "./formulas";
import { findFunction } from "./functions";
import { SELF_WORD } from "./tokens";

/**
 * Result of a calculation that a user types in the place of a number, such as `self * 1.1`. It is not kept as a
 * formula.
 *
 * @param text - Calculation as typed.
 * @param number - Number that it starts from. Null for a blank one, and a message when there is no single number.
 * @param name - Name of the number, which stands for it beside `self`.
 * @param findOtherValue - Gives the fields beside it. Undefined for a number without any, such as an item of a list.
 * @returns Result, or the mistakes.
 */
export function calculateOnce(
    text: string,
    number: number | null | UnusableValue,
    name: string,
    findOtherValue?: FindFieldValue,
): FormulaResult {
    const content = readFormulaText(text);
    if (content.kind === "mistakes") {
        return content;
    }
    const ownValue = typeof number === "number" ? { kind: "number" as const, number } : (number ?? { kind: "blank" });
    const findValue = (key: string): FieldValue | undefined => {
        if (key === name) {
            return ownValue;
        }
        if (findOtherValue !== undefined) {
            return findOtherValue(key);
        }
        if (findFunction(key) !== undefined) {
            return undefined; // one without parentheses has its own message
        }
        return { kind: "unusable", message: `'${key}' must be '${SELF_WORD}', the number in this box.` };
    };
    const result = calculate(content, findValue, ownValue, "number");
    // without an else, it would clear the box
    return result.kind === "blank"
        ? { kind: "mistakes", mistakes: [{ message: "Formula must give a number." }] }
        : result;
}
