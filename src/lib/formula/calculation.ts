import { quotePart } from "./formula-error";
import type { FormulaMistake, TokenSpan } from "./formula-error";
import { findFunction, IF_FUNCTION } from "./functions";
import { roundOff } from "./rounding-error";
import type { ComparisonOperator, FormulaNode } from "./syntax-tree";
import { writeKey, writeText } from "./tokens";
import type { FieldPath } from "./tokens";

const ROUNDING_ERROR_FRACTION = 2 ** -50; // of the larger number, in a sum

/** What a formula finds in a field. */
export type FieldValue =
    | { readonly kind: "number"; readonly number: number }
    | { readonly kind: "boolean"; readonly isTrue: boolean }
    | { readonly kind: "text"; readonly text: string }
    /** Not filled in. */
    | { readonly kind: "blank" }
    /** Object with the fields inside it. */
    | { readonly kind: "object"; readonly findValue: FindFieldValue }
    | { readonly kind: "list" }
    /** Field that this formula must not use, with one sentence for the user. */
    | { readonly kind: "unusable"; readonly message: string };

/** Gives the value of a field of one object by its key. Undefined for a field that is not there. */
export type FindFieldValue = (key: string) => FieldValue | undefined;

/** Why a formula has no result. */
export interface FormulaMistakes {
    readonly kind: "mistakes";
    /** At least one, in the order of the formula. Two can have the same message. */
    readonly mistakes: readonly FormulaMistake[];
}

/** What a formula gives to its field. */
export type ResultValue =
    | { readonly kind: "number"; readonly number: number }
    | { readonly kind: "boolean"; readonly isTrue: boolean }
    /** From an `if` without an else. */
    | { readonly kind: "blank" };

/** What a field with a formula takes, beside a blank. */
export type ResultKind = Exclude<ResultValue["kind"], "blank">;

/** Result of a formula, or why it has none. */
export type FormulaResult = ResultValue | FormulaMistakes;

type OperandKind = "number" | "boolean" | "text" | "other";

/** What a formula finds, with its name for messages. */
interface NamedValue {
    readonly name: string;
    /** Undefined for a field that is not there. */
    readonly value?: FieldValue;
}

/** Part of a formula once it is calculated. */
interface Operand {
    /** Undefined when nothing tells, as for a blank field. */
    readonly kind?: OperandKind;
    /** Undefined for a part with a mistake, for one that is not needed, for an object or a list, and for a blank result. */
    readonly value?: number | boolean | string;
}

const KIND_NAMES: Readonly<Record<OperandKind, string>> = {
    number: "a number",
    boolean: "a boolean",
    text: "a text",
    other: "an object or a list",
};

/**
 * Result of a formula.
 *
 * @param node - Node of the whole formula.
 * @param findValue - Gives the fields that the formula uses.
 * @param ownValue - Value that `self` stands for. Undefined for a field that is not there.
 * @param resultKind - What the result must be. Undefined when both fit.
 * @returns Result with 15 significant digits, or every mistake that does not follow from another one.
 */
export function calculate(
    node: FormulaNode,
    findValue: FindFieldValue,
    ownValue: FieldValue | undefined,
    resultKind?: ResultKind,
): FormulaResult {
    const calculation = new Calculation(findValue, ownValue);
    const { kind, value } = calculation.calculateNode(node);
    const { mistakes } = calculation;
    const isFitting = resultKind === undefined ? kind === "number" || kind === "boolean" : kind === resultKind;
    if (kind !== undefined && !isFitting) {
        mistakes.push({ message: buildResultMessage(resultKind), span: node.span });
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
        mistakes.push({ message: "Result must be a smaller number.", span: node.span });
    }
    if (mistakes.length > 0 || typeof value === "string") {
        return { kind: "mistakes", mistakes };
    }
    if (value === undefined) {
        return { kind: "blank" };
    }
    return typeof value === "number" ? { kind: "number", number: roundOff(value) } : { kind: "boolean", isTrue: value };
}

/**
 * Result for the user.
 *
 * @param result - Result of a formula.
 * @returns JSON number, `true`, `false`, or `blank`.
 */
export function writeResult(result: ResultValue): string {
    switch (result.kind) {
        case "number":
            return String(result.number);
        case "boolean":
            return String(result.isTrue);
        case "blank":
            return "blank";
        default:
            return result satisfies never;
    }
}

function buildResultMessage(resultKind: ResultKind | undefined): string {
    switch (resultKind) {
        case "number":
            return "Formula must give a number.";
        case "boolean":
            return "Formula must give true or false.";
        case undefined:
            return "Formula must give a number, true, or false.";
        default:
            return resultKind satisfies never;
    }
}

// a part with a mistake has no value, and neither has a part that is calculated from it. The other parts still tell theirs
class Calculation {
    readonly mistakes: FormulaMistake[] = [];
    /** Whether the part is not needed for the result. Only what is wrong with any values then counts. */
    private isSkipping = false;

    constructor(
        private readonly findValue: FindFieldValue,
        private readonly ownValue: FieldValue | undefined,
    ) {}

    calculateNode(node: FormulaNode): Operand {
        switch (node.kind) {
            case "number":
                return this.buildOperand("number", node.number);
            case "boolean":
                return this.buildOperand("boolean", node.isTrue);
            case "text":
                return this.buildOperand("text", node.text);
            case "field":
                return this.readValue(this.findField(node.path), node.span);
            case "self":
                return this.readValue({ name: node.source, value: this.ownValue }, node.span);
            case "negation": {
                const number = this.requireNumber(node.part);
                return { kind: "number", value: number === undefined ? undefined : -number };
            }
            case "arithmetic": {
                const left = this.requireNumber(node.left);
                const right = this.requireNumber(node.right);
                const isKnown = left !== undefined && right !== undefined;
                return { kind: "number", value: isKnown ? this.calculateArithmetic(node, left, right) : undefined };
            }
            case "comparison":
                return { kind: "boolean", value: this.compare(node) };
            case "logic":
                return { kind: "boolean", value: this.join(node) };
            case "not": {
                const isTrue = this.requireBoolean(node.part);
                return { kind: "boolean", value: isTrue === undefined ? undefined : !isTrue };
            }
            case "if":
                return this.choose(node);
            case "call":
                return { kind: "number", value: this.calculateCall(node) };
            default:
                return node satisfies never;
        }
    }

    private buildOperand(kind: OperandKind, value: number | boolean | string): Operand {
        return this.isSkipping ? { kind } : { kind, value };
    }

    // a part that another one uses. Without an else, the formula would stop working once no condition is true
    private calculatePart(node: FormulaNode): Operand {
        const openIf = findOpenIf(node);
        if (openIf !== undefined) {
            const message = `'if' must have an else when another part uses its result, such as ${IF_FUNCTION.example}.`;
            this.addMistake(message, openIf.span);
        }
        return this.calculateNode(node);
    }

    private requireNumber(node: FormulaNode): number | undefined {
        const { kind, value } = this.calculatePart(node);
        if (typeof value === "number") {
            return value;
        }
        if (kind !== undefined && kind !== "number") {
            this.addMistake(this.findKeyMessage(node) ?? `${namePart(node)} must be a number.`, node.span);
        }
        return undefined;
    }

    private requireBoolean(node: FormulaNode): boolean | undefined {
        const { kind, value } = this.calculatePart(node);
        if (typeof value === "boolean") {
            return value;
        }
        if (kind !== undefined && kind !== "boolean") {
            this.addMistake(this.findKeyMessage(node) ?? `${namePart(node)} must be true or false.`, node.span);
        }
        return undefined;
    }

    // for a key in quotes, as in SQL
    private findKeyMessage(node: FormulaNode): string | undefined {
        if (node.kind !== "text" || this.findValue(node.text) === undefined) {
            return undefined;
        }
        return `${namePart(node)} must be written as ${writeKey(node.text)} to name a field.`;
    }

    // stops at the first part that decides. `quantity != 0 and total / quantity > 3` then never divides by zero
    private join({ operator, left, right }: Extract<FormulaNode, { kind: "logic" }>): boolean | undefined {
        const isLeftTrue = this.requireBoolean(left);
        const isDecided = isLeftTrue === undefined || isLeftTrue === (operator === "or");
        if (!isDecided) {
            return this.requireBoolean(right);
        }
        const wasSkipping = this.isSkipping;
        this.isSkipping = true;
        this.requireBoolean(right); // a wrong name there is a mistake with any values
        this.isSkipping = wasSkipping;
        return isLeftTrue;
    }

    // only the result that it takes is needed
    private choose({ cases, otherwise, span }: Extract<FormulaNode, { kind: "if" }>): Operand {
        const wasSkipping = this.isSkipping;
        const results: Operand[] = [];
        let value: Operand["value"];
        for (const { condition, result } of cases) {
            const isTrue = this.requireBoolean(condition);
            const isDecidedBefore = this.isSkipping;
            this.isSkipping = isDecidedBefore || isTrue !== true;
            const operand = this.calculateNode(result);
            value ??= operand.value;
            results.push(operand);
            this.isSkipping = isDecidedBefore || isTrue !== false;
        }
        if (otherwise !== undefined) {
            const operand = this.calculateNode(otherwise);
            value ??= operand.value;
            results.push(operand);
        }
        this.isSkipping = wasSkipping;
        const kinds = [...new Set(results.flatMap(({ kind }) => kind ?? []))];
        if (kinds.length > 1) {
            const names = kinds.map((kind) => KIND_NAMES[kind]).join(" and ");
            return { value: this.addMistake(`'if' must give results of the same type, and not ${names}.`, span) };
        }
        return { kind: kinds.at(0), value };
    }

    private compare(node: Extract<FormulaNode, { kind: "comparison" }>): boolean | undefined {
        const { operator, left, right } = node;
        if (operator !== "==" && operator !== "!=") {
            const leftNumber = this.roundPart(left, this.requireNumber(left));
            const rightNumber = this.roundPart(right, this.requireNumber(right));
            const isKnown = leftNumber !== undefined && rightNumber !== undefined;
            return isKnown ? compareNumbers(operator, leftNumber, rightNumber) : undefined;
        }
        const leftSide = this.calculateSide(left, right);
        const rightSide = this.calculateSide(right, left);
        if (leftSide.kind === undefined || rightSide.kind === undefined) {
            return undefined;
        }
        if (leftSide.kind !== rightSide.kind || leftSide.kind === "other") {
            const kinds = `${KIND_NAMES[leftSide.kind]} and ${KIND_NAMES[rightSide.kind]}`;
            const message =
                leftSide.kind === "other"
                    ? `${quotePart(node.source)} must not compare objects or lists.`
                    : `${quotePart(node.source)} must compare values of the same type, and not ${kinds}.`;
            return this.addMistake(message, node.span);
        }
        const leftValue = this.roundPart(left, leftSide.value);
        const rightValue = this.roundPart(right, rightSide.value);
        const isKnown = leftValue !== undefined && rightValue !== undefined;
        return isKnown ? (leftValue === rightValue) === (operator === "==") : undefined;
    }

    // one side of `==` or `!=`
    private calculateSide(node: FormulaNode, otherSide: FormulaNode): Operand {
        const [key] = node.kind === "field" && node.path.length === 1 ? node.path : [];
        const isMissing = key !== undefined && this.findValue(key) === undefined;
        const otherKind = otherSide.kind === "field" ? this.findField(otherSide.path).value?.kind : undefined;
        if (isMissing && (otherKind === "text" || otherKind === "blank")) {
            const message = `Text must be in quotes, such as ${writeText(key)}, as there is no field of that name.`;
            return { value: this.addMistake(message, node.span) };
        }
        return this.calculatePart(node);
    }

    // 0.1 + 0.2 is then 0.3 in a comparison too
    private roundPart<Value extends number | boolean | string>(
        node: FormulaNode,
        value: Value | undefined,
    ): Value | number | undefined {
        if (typeof value !== "number") {
            return value;
        }
        if (!Number.isFinite(value)) {
            return this.addMistake(`${namePart(node)} must be a smaller number.`, node.span);
        }
        return roundOff(value);
    }

    private calculateCall({
        definition,
        arguments: parts,
    }: Extract<FormulaNode, { kind: "call" }>): number | undefined {
        const { name, parameters } = definition;
        const numbers: number[] = [];
        for (const [index, part] of parts.entries()) {
            const { type } = parameters[index];
            const number = this.requireNumber(part);
            if (number === undefined) {
                continue;
            }
            if (type.accepts(number)) {
                numbers.push(number);
            } else {
                this.addMistake(`${namePart(part)} must be ${type.requirement} for ${name}.`, part.span);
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

    // the object on the way instead, when nothing can be inside it
    private findField([firstKey, ...innerKeys]: FieldPath): NamedValue {
        let name = firstKey;
        let value = this.findValue(firstKey);
        for (const key of innerKeys) {
            if (value === undefined || value.kind === "blank" || value.kind === "unusable") {
                break;
            }
            if (value.kind !== "object") {
                const message = `'${name}' must be an object to have the field '${key}'.`;
                return { name, value: { kind: "unusable", message } };
            }
            const innerValue = value.findValue(key);
            if (innerValue === undefined) {
                return { name, value: { kind: "unusable", message: `'${key}' must be a field of '${name}'.` } };
            }
            name = `${name}.${key}`;
            value = innerValue;
        }
        return { name, value };
    }

    private readValue({ name, value }: NamedValue, span: TokenSpan): Operand {
        if (value === undefined) {
            const definition = findFunction(name);
            const message =
                definition === undefined
                    ? `'${name}' must be a field of this object.`
                    : `'${name}' must have parentheses, such as ${definition.example}.`;
            return { value: this.addMistake(message, span) };
        }
        switch (value.kind) {
            case "number":
                return this.buildOperand("number", value.number);
            case "boolean":
                return this.buildOperand("boolean", value.isTrue);
            case "text":
                return this.buildOperand("text", value.text);
            case "blank":
                return { value: this.isSkipping ? undefined : this.addMistake(`'${name}' must be filled in.`, span) };
            case "object":
            case "list":
                return { kind: "other" };
            case "unusable":
                return { value: this.addMistake(value.message, span) };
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
                    const message = `${namePart(rightPart)} must not be 0, as nothing can be divided by it.`;
                    return this.addMistake(message, rightPart.span);
                }
                return left / right;
            case "^":
                if (left === 0 && right < 0) {
                    return this.addMistake(`${namePart(leftPart)} must not be 0 for a negative power.`, leftPart.span);
                }
                if (left < 0 && !Number.isInteger(right)) {
                    const message = `${namePart(leftPart)} must be 0 or more for a power that is no integer.`;
                    return this.addMistake(message, leftPart.span);
                }
                return left ** right;
            default:
                return operator satisfies never;
        }
    }

    // gives undefined, the value of a part with a mistake
    private addMistake(message: string, span: TokenSpan): undefined {
        this.mistakes.push({ message, span });
    }
}

function compareNumbers(operator: Exclude<ComparisonOperator, "==" | "!=">, left: number, right: number): boolean {
    switch (operator) {
        case "<":
            return left < right;
        case "<=":
            return left <= right;
        case ">":
            return left > right;
        case ">=":
            return left >= right;
        default:
            return operator satisfies never;
    }
}

// the `if` that can give a blank
function findOpenIf(node: FormulaNode): FormulaNode | undefined {
    if (node.kind !== "if") {
        return undefined;
    }
    const { cases, otherwise } = node;
    return otherwise === undefined
        ? node
        : [...cases.map(({ result }) => result), otherwise].map(findOpenIf).find(Boolean);
}

// a field by its keys, without the braces that the formula needs
function namePart(node: FormulaNode): string {
    return node.kind === "field" ? `'${node.path.join(".")}'` : quotePart(node.source);
}

// 0.1 + 0.2 - 0.3 is 0, not 5.6e-17
function add(left: number, right: number): number {
    const sum = left + right;
    const errorMax = Math.max(Math.abs(left), Math.abs(right)) * ROUNDING_ERROR_FRACTION;
    return Math.abs(sum) < errorMax ? 0 : sum;
}
