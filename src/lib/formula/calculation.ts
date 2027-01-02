import { quotePart } from "./formula-error";
import type { FormulaMistake, TokenSpan } from "./formula-error";
import { findFunction, IF_FUNCTION } from "./functions";
import type { AggregateFunction } from "./functions";
import { add, roundOff } from "./rounding-error";
import { findInnerNodes } from "./syntax-tree";
import type { ComparisonOperator, FieldNode, FormulaNode } from "./syntax-tree";
import { writeKey, writeText } from "./tokens";
import type { FieldPath } from "./tokens";

/** What a formula finds in a field. */
export type FieldValue =
    | { readonly kind: "number"; readonly number: number }
    | { readonly kind: "boolean"; readonly isTrue: boolean }
    | { readonly kind: "text"; readonly text: string }
    /** Not filled in. */
    | { readonly kind: "blank" }
    /** Object with the fields inside it. */
    | { readonly kind: "object"; readonly findValue: FindFieldValue }
    /** List with its items, in their order. */
    | { readonly kind: "list"; readonly findItems: () => readonly FieldValue[] }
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

type OperandKind = "number" | "boolean" | "text" | "object" | "list";

/** An object only counts as one value, so its fields stand for it. */
type OperandValue = number | boolean | string | FindFieldValue;

/** What a formula finds, with its name for messages. */
interface NamedValue {
    readonly name: string;
    /** Undefined for a field that is not there. */
    readonly value?: FieldValue;
    /** Whether it is the field of an item, which is left out without a value. Undefined for no. */
    readonly isOfItem?: boolean;
}

/** List that an aggregate function goes through, and its item that is calculated now. */
interface ItemScope {
    /** Ways from the item to the fields that the formula uses. */
    readonly innerPaths: ReadonlyMap<FormulaNode, FieldPath>;
    /** Undefined for a list without items. */
    readonly item?: FieldValue;
    /** Whether a value that the calculation needs is blank in this item. */
    isLeftOut: boolean;
}

/** List in an aggregate function. */
interface UsedList {
    readonly name: string;
    readonly items: readonly FieldValue[];
    readonly innerPaths: ReadonlyMap<FormulaNode, FieldPath>;
}

/** Mistake of one or more items. */
interface ItemMistake {
    readonly mistake: FormulaMistake;
    readonly firstIndex: number;
    lastIndex: number;
    itemCount: number;
}

/** Part of a formula once it is calculated. */
interface Operand {
    /** Undefined when nothing tells, as for a blank field. */
    readonly kind?: OperandKind;
    /** Undefined for a part with a mistake, for one that is not needed, for a list, and for a blank result. */
    readonly value?: OperandValue;
}

const KIND_NAMES: Readonly<Record<OperandKind, string>> = {
    number: "a number",
    boolean: "a boolean",
    text: "a text",
    object: "an object",
    list: "a list",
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
    if (mistakes.length > 0 || typeof value === "string" || typeof value === "function") {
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
    /** Undefined outside an aggregate function. */
    private scope: ItemScope | undefined;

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
                return this.readValue(this.findNodeValue(node), node.span);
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
            case "aggregate":
                return { kind: "number", value: this.aggregate(node) };
            default:
                return node satisfies never;
        }
    }

    private buildOperand(kind: OperandKind, value: OperandValue): Operand {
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
        return this.readNumber(node, this.calculatePart(node));
    }

    private readNumber(node: FormulaNode, { kind, value }: Operand): number | undefined {
        if (typeof value === "number") {
            return value;
        }
        if (kind === "list" && node.kind === "field") {
            return this.addMistake(buildAggregateMessage(node.path), node.span);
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
        const isComparable = ![leftSide.kind, rightSide.kind].some((kind) => kind === "object" || kind === "list");
        if (leftSide.kind !== rightSide.kind || !isComparable) {
            const kinds = `${KIND_NAMES[leftSide.kind]} and ${KIND_NAMES[rightSide.kind]}`;
            const message = isComparable
                ? `${quotePart(node.source)} must compare values of the same type, and not ${kinds}.`
                : `${quotePart(node.source)} must not compare objects or lists.`;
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
        const otherKind = otherSide.kind === "field" ? this.findNodeValue(otherSide).value?.kind : undefined;
        if (isMissing && (otherKind === "text" || otherKind === "blank")) {
            const message = `Text must be in quotes, such as ${writeText(key)}, as there is no field of that name.`;
            return { value: this.addMistake(message, node.span) };
        }
        return this.calculatePart(node);
    }

    // 0.1 + 0.2 is then 0.3 in a comparison too
    private roundPart<Value extends OperandValue>(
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

    // goes through a list, with the same calculation for each item
    private aggregate({ definition, part }: Extract<FormulaNode, { kind: "aggregate" }>): number | undefined {
        const mistakeCount = this.mistakes.length;
        const list = this.findList(definition, part);
        if (list === undefined) {
            return undefined;
        }
        const { items, innerPaths } = list;
        const numbers: number[] = [];
        let valueCount = 0;
        const itemMistakes = new Map<string, ItemMistake>();
        for (const [index, item] of items.entries()) {
            this.scope = { innerPaths, item, isLeftOut: false };
            const value = this.calculateItem(definition, part);
            if (this.mistakes.length > mistakeCount) {
                addItemMistakes(itemMistakes, this.mistakes.splice(mistakeCount), index);
            }
            if (value === undefined || this.scope.isLeftOut) {
                continue;
            }
            valueCount += 1;
            if (typeof value === "number") {
                numbers.push(value);
            }
        }
        if (items.length === 0) {
            this.checkWithoutItems(definition, part, innerPaths);
        }
        this.scope = undefined;
        this.addMissingFields(list);
        this.mistakes.push(...writeItemMistakes(itemMistakes, items.length));
        if (this.isSkipping || this.mistakes.length > mistakeCount) {
            return undefined;
        }
        if (definition.needsValue && valueCount === 0) {
            const message = `${namePart(part)} must have at least one value for ${definition.name}.`;
            return this.addMistake(message, part.span);
        }
        return definition.valueType === "number" ? definition.calculate(numbers) : definition.calculate(valueCount);
    }

    // a wrong name is a mistake in an empty list too
    private checkWithoutItems(
        definition: AggregateFunction,
        part: FormulaNode,
        innerPaths: ItemScope["innerPaths"],
    ): void {
        const wasSkipping = this.isSkipping;
        this.isSkipping = true;
        this.scope = { innerPaths, isLeftOut: false };
        this.calculateItem(definition, part);
        this.isSkipping = wasSkipping;
    }

    // undefined for an item that is left out. An `if` needs no else here
    private calculateItem({ name, valueType }: AggregateFunction, part: FormulaNode): OperandValue | undefined {
        const operand = this.calculateNode(part);
        if (valueType === "number") {
            return this.readNumber(part, operand);
        }
        if (operand.kind === "boolean") {
            // would count the false ones too
            const message = `${namePart(part)} must be in an if for ${name}, such as ${name}(if(${part.source}, 1)).`;
            return this.addMistake(message, part.span);
        }
        return operand.value;
    }

    // undefined with a mistake
    private findList({ name, example }: AggregateFunction, part: FormulaNode): UsedList | undefined {
        const fields = findFieldNodes(part);
        const innerPaths = new Map<FormulaNode, FieldPath>();
        const lists = new Map<string, () => readonly FieldValue[]>();
        for (const field of fields) {
            const { path } = field;
            const { value, depth } = this.findFirstList(path);
            if (value?.kind === "list") {
                innerPaths.set(field, path.slice(depth));
                lists.set(path.slice(0, depth).join("."), value.findItems);
            }
        }
        const [[listName, findItems] = [], ...others] = lists;
        if (others.length > 0) {
            const names = [...lists.keys()].map((list) => `'${list}'`).join(" and ");
            return this.addMistake(`'${name}' must use only one list, and not ${names}.`, part.span);
        }
        if (listName !== undefined && findItems !== undefined) {
            return { name: listName, items: findItems(), innerPaths };
        }
        const isUnknown = fields.some(({ path }) => {
            const { value } = this.findField(path);
            return value === undefined || value.kind === "blank" || value.kind === "unusable";
        });
        if (isUnknown) {
            this.calculateNode(part); // tells what is wrong with the field
            return undefined;
        }
        return this.addMistake(`${namePart(part)} must use a list for ${name}, such as ${example}.`, part.span);
    }

    // the last value on the way when there is no list, and the number of keys up to it
    private findFirstList(path: FieldPath): { readonly value?: FieldValue; readonly depth: number } {
        let value = this.findValue(path[0]);
        let depth = 1;
        while (value?.kind === "object" && depth < path.length) {
            value = value.findValue(path[depth]);
            depth += 1;
        }
        return { value, depth };
    }

    // an item may lack a field that others have. One that no item has is a wrong name
    private addMissingFields({ name, items, innerPaths }: UsedList): void {
        if (items.every(({ kind }) => kind === "blank")) {
            return;
        }
        for (const [{ span }, path] of innerPaths) {
            if (!items.some((item) => findInnerValue(item, path) !== undefined)) {
                this.addMistake(`'${path.join(".")}' must be a field of an item of '${name}'.`, span);
            }
        }
    }

    private findNodeValue(node: FieldNode & FormulaNode): NamedValue {
        const innerPath = this.scope?.innerPaths.get(node);
        if (this.scope === undefined || innerPath === undefined) {
            return this.findField(node.path);
        }
        const { item } = this.scope;
        return { name: node.path.join("."), value: item && findInnerValue(item, innerPath), isOfItem: true };
    }

    // the object on the way instead, when nothing can be inside it
    private findField(path: FieldPath): NamedValue {
        const [firstKey, ...innerKeys] = path;
        let name = firstKey;
        let value = this.findValue(firstKey);
        for (const key of innerKeys) {
            if (value === undefined || value.kind === "blank" || value.kind === "unusable") {
                break;
            }
            if (value.kind === "list") {
                return { name, value: { kind: "unusable", message: buildAggregateMessage(path) } };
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

    private readValue({ name, value, isOfItem = false }: NamedValue, span: TokenSpan): Operand {
        if (this.scope !== undefined && isOfItem && (value === undefined || value.kind === "blank")) {
            this.scope.isLeftOut ||= !this.isSkipping;
            return {};
        }
        if (isOfItem && value?.kind === "list") {
            return { value: this.addMistake(`'${name}' must not be a list inside a list.`, span) };
        }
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
                return this.buildOperand("object", value.findValue);
            case "list":
                return { kind: "list" };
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

function findFieldNodes(node: FormulaNode): readonly (FieldNode & FormulaNode)[] {
    return node.kind === "field" ? [node] : findInnerNodes(node).flatMap(findFieldNodes);
}

// undefined where the item has no such field
function findInnerValue(item: FieldValue, path: FieldPath): FieldValue | undefined {
    let value: FieldValue | undefined = item;
    for (const key of path) {
        if (value?.kind === "list") {
            return value; // a list inside a list, which has its own message
        }
        value = value?.kind === "object" ? value.findValue(key) : undefined;
    }
    return value;
}

function addItemMistakes(known: Map<string, ItemMistake>, mistakes: readonly FormulaMistake[], index: number): void {
    for (const mistake of mistakes) {
        const { message, span } = mistake;
        const name = `${span?.first} ${message}`;
        const same = known.get(name);
        if (same === undefined) {
            known.set(name, { mistake, firstIndex: index, lastIndex: index, itemCount: 1 });
        } else if (same.lastIndex !== index) {
            same.lastIndex = index;
            same.itemCount += 1;
        }
    }
}

// with the first item that has the mistake, unless all of them have it. One for each part, in the order of the formula
function writeItemMistakes(known: ReadonlyMap<string, ItemMistake>, itemCount: number): readonly FormulaMistake[] {
    const mistakes = new Map<string, FormulaMistake>();
    for (const { mistake, firstIndex, itemCount: count } of known.values()) {
        const { message, span } = mistake;
        const place = `${span?.first}-${span?.last}`;
        if (!mistakes.has(place)) {
            const inItem = `In item ${firstIndex + 1}, ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
            mistakes.set(place, count === itemCount ? mistake : { message: inItem, span });
        }
    }
    return [...mistakes.values()].sort((one, other) => (one.span?.first ?? 0) - (other.span?.first ?? 0));
}

function buildAggregateMessage(path: FieldPath): string {
    const name = path.map(writeKey).join(".");
    return `'${path.join(".")}' must be in a function for lists, such as sum(${name}).`;
}

// a field by its keys, without the braces that the formula needs
function namePart(node: FormulaNode): string {
    return node.kind === "field" ? `'${node.path.join(".")}'` : quotePart(node.source);
}
