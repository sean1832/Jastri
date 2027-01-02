import { isOperandEnd, readTokens } from "./tokens";

/** Change of a typed operator to the one of a formula. */
export interface OperatorChange {
    /** Offset of the typed operator. It ends at the caret. */
    readonly start: number;
    /** Operator to put there, with the spaces that a word needs. */
    readonly insert: string;
}

// of Excel and programming languages
const FORMULA_OPERATORS: ReadonlyMap<string, string> = new Map([
    ["=", "=="],
    ["<>", "!="],
    ["&", "and"],
    ["&&", "and"],
    ["|", "or"],
    ["||", "or"],
    ["!", "not"],
]);
const HALF_OPERATORS: readonly string[] = ["&", "|"]; // the second sign may still come

/**
 * Operator of a formula that does the same as one of another language.
 *
 * @param text - Operator as typed.
 * @returns Operator of a formula. Undefined for a text that is none.
 */
export function findFormulaOperator(text: string): string | undefined {
    return FORMULA_OPERATORS.get(text);
}

/**
 * Change of the operator before the caret, once the next character shows that it is complete. `=` can still become `==`.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @param next - Character that the user types there.
 * @returns Change, undefined when the operator stays and where there is none.
 */
export function findOperatorChange(text: string, caret: number, next: string): OperatorChange | undefined {
    const tokens = readTokens(text.slice(0, caret));
    const typed = tokens.at(-1);
    if (typed?.kind !== "unknown" || typed.end !== caret || next === "=" || HALF_OPERATORS.includes(typed.text)) {
        return undefined;
    }
    const operator = findFormulaOperator(typed.text);
    const isAfterValue = isOperandEnd(tokens.at(-2));
    if (operator === undefined || isAfterValue === (operator === "not")) {
        return undefined; // such as the `=` at the start of an Excel formula
    }
    const isWord = /^[a-z]/.test(operator);
    const isTouching = isWord && /[^\s(,]$/.test(text.slice(0, typed.start));
    const needsSpace = isWord && !/\s/.test(next);
    return { start: typed.start, insert: `${isTouching ? " " : ""}${operator}${needsSpace ? " " : ""}` };
}
