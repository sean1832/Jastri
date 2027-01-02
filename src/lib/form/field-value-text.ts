import type { FormulaField } from "../document/results";
import { writeText } from "../formula/tokens";

const TEXT_LENGTH_MAX = 40; // characters, as a description can fill a page

/**
 * Value of a field beside a formula, for the user.
 *
 * @param field - Field that the formula can name.
 * @returns Value on one line as the formula would have it, a long text cut. `{3}` for an object with three fields, and
 * "Blank" for a field that is not filled in.
 */
export function writeFieldValue({ kind, text }: FormulaField): string {
    if (kind === "blank") {
        return "Blank";
    }
    if (kind !== "text") {
        return text;
    }
    const line = text.slice(0, TEXT_LENGTH_MAX + 1).replace(/\s+/g, " ");
    return writeText(text.length > TEXT_LENGTH_MAX ? `${line.slice(0, TEXT_LENGTH_MAX)}...` : line);
}
