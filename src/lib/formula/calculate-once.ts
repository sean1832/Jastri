import { calculate } from "./calculation";
import type { FieldValue, FormulaResult } from "./calculation";
import { readFormulaText } from "./formulas";
import { findFunction } from "./functions";

/** Name of the number itself in a calculation, as an item of a list has no name of its own. */
export const OWN_NUMBER_NAME = "value";

/**
 * Result of a calculation that a user types in the place of a number, such as `value * 1.1`. It is not kept as a
 * formula.
 *
 * @param text - Calculation as typed.
 * @param number - Number that it starts from. Null for a blank one.
 * @param name - Name of the number, which stands for it beside `value`.
 * @returns Result, or the mistakes. It can use no other field.
 */
export function calculateOnce(text: string, number: number | null, name: string): FormulaResult {
    const content = readFormulaText(text);
    if (content.kind === "mistakes") {
        return content;
    }
    return calculate(content, (key): FieldValue | undefined => {
        if (key === OWN_NUMBER_NAME || key === name) {
            return number === null ? { kind: "blank" } : { kind: "number", number };
        }
        if (findFunction(key) !== undefined) {
            return undefined; // a function without parentheses has its own message
        }
        return { kind: "unusable", message: `'${key}' must be '${OWN_NUMBER_NAME}', the number in this box.` };
    });
}
