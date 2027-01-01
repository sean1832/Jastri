import { FormulaError } from "./formula-error";
import type { FormulaNode } from "./syntax-tree";

const SIGNIFICANT_DIGITS = 15; // a double holds no more, so 0.1 + 0.2 gives 0.3
const ROUNDING_ERROR_FRACTION = 2 ** -50; // of the larger number, in a sum
const DECIMALS_MAX = 15; // of `round`

/** What a formula finds in a field. Blank for one that is not filled in, other for a value that is no number. */
export type FieldValue = { readonly kind: "number"; readonly number: number } | { readonly kind: "blank" | "other" };

/** Gives the value of a field by its key. Undefined for a field that is not there. */
export type FindFieldValue = (key: string) => FieldValue | undefined;

/**
 * Number with its floating-point error rounded off.
 *
 * @param number - Number to round.
 * @returns Closest number with 15 significant digits.
 */
export function roundOff(number: number): number {
    return Number(number.toPrecision(SIGNIFICANT_DIGITS));
}

/**
 * Result of a formula.
 *
 * @param node - Node of the whole formula.
 * @param findValue - Gives the fields that it uses.
 * @returns Result, with 15 significant digits.
 * @throws FormulaError when a field or a number does not fit.
 */
export function calculate(node: FormulaNode, findValue: FindFieldValue): number {
    const result = calculateNode(node, findValue);
    if (!Number.isFinite(result)) {
        throw new FormulaError("Result must be a smaller number.");
    }
    return roundOff(result);
}

function calculateNode(node: FormulaNode, findValue: FindFieldValue): number {
    switch (node.kind) {
        case "number":
            return node.number;
        case "field":
            return readField(node.key, findValue(node.key));
        case "negation":
            return -calculateNode(node.part, findValue);
        case "arithmetic": {
            const left = calculateNode(node.left, findValue);
            const right = calculateNode(node.right, findValue);
            return calculateArithmetic(node, left, right);
        }
        case "squareRoot": {
            const number = calculateNode(node.part, findValue);
            if (number < 0) {
                throw new FormulaError(`${node.part.source} must be 0 or more for sqrt.`);
            }
            return Math.sqrt(number);
        }
        case "round": {
            const number = calculateNode(node.part, findValue);
            const decimals = node.decimals === undefined ? 0 : calculateNode(node.decimals, findValue);
            if (!Number.isInteger(decimals) || decimals < 0 || decimals > DECIMALS_MAX) {
                const source = node.decimals?.source;
                throw new FormulaError(`${source} must be an integer in [0, ${DECIMALS_MAX}], the decimals to keep.`);
            }
            return roundDecimals(number, decimals);
        }
        default:
            return node satisfies never;
    }
}

function readField(key: string, value: FieldValue | undefined): number {
    const name = key === "" ? '""' : key; // JSON allows an empty key
    if (value === undefined) {
        throw new FormulaError(`${name} must be a field of this object.`);
    }
    switch (value.kind) {
        case "number":
            return value.number;
        case "blank":
            throw new FormulaError(`${name} must be filled in.`);
        case "other":
            throw new FormulaError(`${name} must be a number.`);
        default:
            return value satisfies never;
    }
}

function calculateArithmetic(
    { sign, left: leftPart, right: rightPart }: Extract<FormulaNode, { kind: "arithmetic" }>,
    left: number,
    right: number,
): number {
    switch (sign) {
        case "+":
            return add(left, right);
        case "-":
            return add(left, -right);
        case "*":
            return left * right;
        case "/":
            if (right === 0) {
                throw new FormulaError(`${rightPart.source} must not be 0, as nothing can be divided by it.`);
            }
            return left / right;
        case "^":
            if (left === 0 && right < 0) {
                throw new FormulaError(`${leftPart.source} must not be 0 for a negative power.`);
            }
            if (left < 0 && !Number.isInteger(right)) {
                throw new FormulaError(`${leftPart.source} must be 0 or more for a power that is no integer.`);
            }
            return left ** right;
        default:
            return sign satisfies never;
    }
}

// 0.1 + 0.2 - 0.3 is 0, not 5.6e-17
function add(left: number, right: number): number {
    const sum = left + right;
    const errorMax = Math.max(Math.abs(left), Math.abs(right)) * ROUNDING_ERROR_FRACTION;
    return Math.abs(sum) < errorMax ? 0 : sum;
}

// halves go away from 0, as in Excel: 2.5 to 3 and -2.5 to -3
function roundDecimals(number: number, decimals: number): number {
    const scale = 10 ** decimals;
    const scaled = Math.abs(number) * scale;
    if (scaled >= Number.MAX_SAFE_INTEGER) {
        return number; // a double this large has no more decimals to drop
    }
    const rounded = Math.round(roundOff(scaled)); // 1.005 * 100 is 100.49999999999999
    return (Math.sign(number) * rounded) / scale;
}
