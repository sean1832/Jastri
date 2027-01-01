import { FormulaError } from "./formula-error";
import { findFunction } from "./functions";
import { roundOff } from "./rounding-error";
import type { FormulaNode } from "./syntax-tree";

const ROUNDING_ERROR_FRACTION = 2 ** -50; // of the larger number, in a sum

/** What a formula finds in a field. Blank for one that is not filled in, other for a value that is no number. */
export type FieldValue = { readonly kind: "number"; readonly number: number } | { readonly kind: "blank" | "other" };

/** Gives the value of a field by its key. Undefined for a field that is not there. */
export type FindFieldValue = (key: string) => FieldValue | undefined;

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
        throw new FormulaError("Result must be a smaller number.", node.span);
    }
    return roundOff(result);
}

function calculateNode(node: FormulaNode, findValue: FindFieldValue): number {
    switch (node.kind) {
        case "number":
            return node.number;
        case "field":
            return readField(node, findValue(node.key));
        case "negation":
            return -calculateNode(node.part, findValue);
        case "arithmetic": {
            const left = calculateNode(node.left, findValue);
            const right = calculateNode(node.right, findValue);
            return calculateArithmetic(node, left, right);
        }
        case "call":
            return calculateCall(node, findValue);
        default:
            return node satisfies never;
    }
}

function calculateCall(
    { definition, arguments: parts }: Extract<FormulaNode, { kind: "call" }>,
    findValue: FindFieldValue,
): number {
    const { name, parameters } = definition;
    const numbers: number[] = [];
    for (const [index, part] of parts.entries()) {
        const { type } = parameters[index];
        const number = calculateNode(part, findValue);
        if (!type.accepts(number)) {
            throw new FormulaError(`${part.source} must be ${type.requirement} for ${name}.`, part.span);
        }
        numbers.push(number);
    }
    for (const { defaultValue } of parameters.slice(parts.length)) {
        if (defaultValue !== undefined) {
            numbers.push(defaultValue); // the parser lets only these be left out
        }
    }
    return definition.calculate(...numbers);
}

function readField({ key, span }: Extract<FormulaNode, { kind: "field" }>, value: FieldValue | undefined): number {
    const name = key === "" ? '""' : key; // JSON allows an empty key
    if (value === undefined) {
        const definition = findFunction(key);
        const message =
            definition === undefined
                ? `${name} must be a field of this object.`
                : `${name} must have parentheses, such as ${definition.example}.`;
        throw new FormulaError(message, span);
    }
    switch (value.kind) {
        case "number":
            return value.number;
        case "blank":
            throw new FormulaError(`${name} must be filled in.`, span);
        case "other":
            throw new FormulaError(`${name} must be a number.`, span);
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
                const message = `${rightPart.source} must not be 0, as nothing can be divided by it.`;
                throw new FormulaError(message, rightPart.span);
            }
            return left / right;
        case "^":
            if (left === 0 && right < 0) {
                throw new FormulaError(`${leftPart.source} must not be 0 for a negative power.`, leftPart.span);
            }
            if (left < 0 && !Number.isInteger(right)) {
                const message = `${leftPart.source} must be 0 or more for a power that is no integer.`;
                throw new FormulaError(message, leftPart.span);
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
