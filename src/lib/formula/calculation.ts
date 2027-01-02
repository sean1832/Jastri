import type { FormulaMistake, TokenSpan } from "./formula-error";
import { findFunction } from "./functions";
import { roundOff } from "./rounding-error";
import type { FormulaNode } from "./syntax-tree";

const ROUNDING_ERROR_FRACTION = 2 ** -50; // of the larger number, in a sum

/** What a formula finds in a field. */
export type FieldValue =
    | { readonly kind: "number"; readonly number: number }
    /** Not filled in. */
    | { readonly kind: "blank" }
    /** Value that is no number. */
    | { readonly kind: "other" }
    /** Field that this formula must not use, with one sentence for the user. */
    | { readonly kind: "unusable"; readonly message: string };

/** Gives the value of a field by its key. Undefined for a field that is not there. */
export type FindFieldValue = (key: string) => FieldValue | undefined;

/** Why a formula has no result. */
export interface FormulaMistakes {
    readonly kind: "mistakes";
    /** At least one, in the order of the formula. Two can have the same message. */
    readonly mistakes: readonly FormulaMistake[];
}

/** Result of a formula, or why it has none. */
export type FormulaResult = { readonly kind: "number"; readonly number: number } | FormulaMistakes;

/**
 * Result of a formula.
 *
 * @param node - Node of the whole formula.
 * @param findValue - Gives the fields that the formula uses.
 * @param ownValue - Value that `self` stands for. Undefined for a field that is not there.
 * @returns Result with 15 significant digits, or every mistake that does not follow from another one.
 */
export function calculate(
    node: FormulaNode,
    findValue: FindFieldValue,
    ownValue: FieldValue | undefined,
): FormulaResult {
    const calculation = new Calculation(findValue, ownValue);
    const number = calculation.calculateNode(node);
    if (number === undefined) {
        return { kind: "mistakes", mistakes: calculation.mistakes };
    }
    if (!Number.isFinite(number)) {
        return { kind: "mistakes", mistakes: [{ message: "Result must be a smaller number.", span: node.span }] };
    }
    return { kind: "number", number: roundOff(number) };
}

// a part with a mistake is undefined, and so is every part that is calculated from it. The other parts still tell theirs
class Calculation {
    readonly mistakes: FormulaMistake[] = [];

    constructor(
        private readonly findValue: FindFieldValue,
        private readonly ownValue: FieldValue | undefined,
    ) {}

    calculateNode(node: FormulaNode): number | undefined {
        switch (node.kind) {
            case "number":
                return node.number;
            case "field":
                return this.readValue(node.key, this.findValue(node.key), node.span);
            case "self":
                return this.readValue(node.source, this.ownValue, node.span);
            case "negation": {
                const number = this.calculateNode(node.part);
                return number === undefined ? undefined : -number;
            }
            case "arithmetic": {
                const left = this.calculateNode(node.left);
                const right = this.calculateNode(node.right);
                return left === undefined || right === undefined
                    ? undefined
                    : this.calculateArithmetic(node, left, right);
            }
            case "call":
                return this.calculateCall(node);
            default:
                return node satisfies never;
        }
    }

    private calculateCall({
        definition,
        arguments: parts,
    }: Extract<FormulaNode, { kind: "call" }>): number | undefined {
        const { name, parameters } = definition;
        const numbers: number[] = [];
        for (const [index, part] of parts.entries()) {
            const { type } = parameters[index];
            const number = this.calculateNode(part);
            if (number === undefined) {
                continue;
            }
            if (type.accepts(number)) {
                numbers.push(number);
            } else {
                this.addMistake(`'${part.source}' must be ${type.requirement} for ${name}.`, part.span);
            }
        }
        if (numbers.length < parts.length) {
            return undefined;
        }
        for (const { defaultValue } of parameters.slice(parts.length)) {
            if (defaultValue !== undefined) {
                numbers.push(defaultValue); // the parser lets only these be left out
            }
        }
        return definition.calculate(...numbers);
    }

    private readValue(name: string, value: FieldValue | undefined, span: TokenSpan): number | undefined {
        if (value === undefined) {
            const definition = findFunction(name);
            const message =
                definition === undefined
                    ? `'${name}' must be a field of this object.`
                    : `'${name}' must have parentheses, such as ${definition.example}.`;
            return this.addMistake(message, span);
        }
        switch (value.kind) {
            case "number":
                return value.number;
            case "blank":
                return this.addMistake(`'${name}' must be filled in.`, span);
            case "other":
                return this.addMistake(`'${name}' must be a number.`, span);
            case "unusable":
                return this.addMistake(value.message, span);
            default:
                return value satisfies never;
        }
    }

    private calculateArithmetic(
        { operator, left: leftPart, right: rightPart }: Extract<FormulaNode, { kind: "arithmetic" }>,
        left: number,
        right: number,
    ): number | undefined {
        switch (operator) {
            case "+":
                return add(left, right);
            case "-":
                return add(left, -right);
            case "*":
                return left * right;
            case "/":
                if (right === 0) {
                    const message = `'${rightPart.source}' must not be 0, as nothing can be divided by it.`;
                    return this.addMistake(message, rightPart.span);
                }
                return left / right;
            case "^":
                if (left === 0 && right < 0) {
                    return this.addMistake(`'${leftPart.source}' must not be 0 for a negative power.`, leftPart.span);
                }
                if (left < 0 && !Number.isInteger(right)) {
                    const message = `'${leftPart.source}' must be 0 or more for a power that is no integer.`;
                    return this.addMistake(message, leftPart.span);
                }
                return left ** right;
            default:
                return operator satisfies never;
        }
    }

    // gives undefined, the number of a part with a mistake
    private addMistake(message: string, span: TokenSpan): undefined {
        this.mistakes.push({ message, span });
    }
}

// 0.1 + 0.2 - 0.3 is 0, not 5.6e-17
function add(left: number, right: number): number {
    const sum = left + right;
    const errorMax = Math.max(Math.abs(left), Math.abs(right)) * ROUNDING_ERROR_FRACTION;
    return Math.abs(sum) < errorMax ? 0 : sum;
}
