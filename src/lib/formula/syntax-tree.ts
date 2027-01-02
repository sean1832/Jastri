import { readLiteralPart } from "./field-path";
import type { FieldPath, IndexStep, LookupCondition, LookupStep } from "./field-path";
import { FormulaError, quotePart } from "./formula-error";
import type { TokenSpan } from "./formula-error";
import { findFormulaOperator } from "./foreign-operators";
import { FUNCTIONS, writeArguments } from "./functions";
import type { AggregateFunction, FormulaFunction, IfFunction, NumberFunction } from "./functions";
import { readTokens, writeKey } from "./tokens";
import type { Token } from "./tokens";

/** Largest number of characters in a formula on one line, as a file from someone else must not freeze the app. */
export const FORMULA_LENGTH_MAX = 2000;
const NESTING_LEVELS_MAX = 10; // parentheses and brackets inside each other, those of functions too

/** Operator between two parts of a calculation. */
export type ArithmeticOperator = "+" | "-" | "*" | "/" | "^";

const COMPARISON_OPERATORS = ["<", "<=", ">", ">=", "==", "!="] as const;
/** Operator between two values that gives true or false. */
export type ComparisonOperator = (typeof COMPARISON_OPERATORS)[number];

interface NumberNode {
    readonly kind: "number";
    readonly number: number;
}

interface BooleanNode {
    readonly kind: "boolean";
    readonly isTrue: boolean;
}

interface TextNode {
    readonly kind: "text";
    readonly text: string;
}

/** A field, or the same field of every item in a list. */
export interface FieldNode {
    readonly kind: "field";
    readonly path: FieldPath;
}

/** The field that the formula is for. */
interface SelfNode {
    readonly kind: "self";
}

interface NegationNode {
    readonly kind: "negation";
    readonly part: FormulaNode;
}

interface ArithmeticNode {
    readonly kind: "arithmetic";
    readonly operator: ArithmeticOperator;
    readonly left: FormulaNode;
    readonly right: FormulaNode;
}

interface ComparisonNode {
    readonly kind: "comparison";
    readonly operator: ComparisonOperator;
    readonly left: FormulaNode;
    readonly right: FormulaNode;
}

/** Two conditions in one. */
interface LogicNode {
    readonly kind: "logic";
    readonly operator: "and" | "or";
    readonly left: FormulaNode;
    readonly right: FormulaNode;
}

/** The opposite of a condition. */
interface NotNode {
    readonly kind: "not";
    readonly part: FormulaNode;
}

/** A condition of an `if`, and the result when it is the first that is true. */
interface IfCase {
    readonly condition: FormulaNode;
    readonly result: FormulaNode;
}

interface IfNode {
    readonly kind: "if";
    /** At least one. */
    readonly cases: readonly IfCase[];
    /** Result when no condition is true. Undefined for a blank one. */
    readonly otherwise?: FormulaNode;
}

interface CallNode {
    readonly kind: "call";
    readonly definition: NumberFunction;
    /** Parts in the order of the parameters. Those left out at the end are missing. */
    readonly arguments: readonly FormulaNode[];
}

/** An aggregate function of a list. */
interface AggregateNode {
    readonly kind: "aggregate";
    readonly definition: AggregateFunction;
    /** Calculation for one item. Holds no other aggregate function. */
    readonly part: FormulaNode;
}

/** One kind of calculation in a formula. */
type NodeContent =
    | NumberNode
    | BooleanNode
    | TextNode
    | FieldNode
    | SelfNode
    | NegationNode
    | ArithmeticNode
    | ComparisonNode
    | LogicNode
    | NotNode
    | IfNode
    | CallNode
    | AggregateNode;

/** Part of a formula, with the parts that it is calculated from. */
export type FormulaNode = NodeContent & {
    /** Text of the part, for messages. */
    readonly source: string;
    readonly span: TokenSpan;
};

/**
 * Parts of a formula in the order of their calculation.
 *
 * @param formula - Formula as typed.
 * @returns Node of the whole formula.
 * @throws FormulaError for a formula with a mistake, and for one over a limit.
 */
export function readSyntaxTree(formula: string): FormulaNode {
    if (formula.length > FORMULA_LENGTH_MAX) {
        throw new FormulaError(`Formula must have at most ${FORMULA_LENGTH_MAX} characters.`);
    }
    const tokens = readTokens(formula);
    requireNesting(tokens);
    return new Parser(formula, tokens).readFormula();
}

/**
 * Parts that a part of a formula is calculated from.
 *
 * @param node - Part of a formula.
 * @returns Parts directly inside it, in the order of the formula.
 */
export function findInnerNodes(node: FormulaNode): readonly FormulaNode[] {
    switch (node.kind) {
        case "number":
        case "boolean":
        case "text":
        case "field":
        case "self":
            return [];
        case "negation":
        case "not":
        case "aggregate":
            return [node.part];
        case "arithmetic":
        case "comparison":
        case "logic":
            return [node.left, node.right];
        case "if": {
            const cases = node.cases.flatMap(({ condition, result }) => [condition, result]);
            return node.otherwise === undefined ? cases : [...cases, node.otherwise];
        }
        case "call":
            return node.arguments;
        default:
            return node satisfies never;
    }
}

function requireNesting(tokens: readonly Token[]): void {
    let level = 0;
    for (const [index, { text }] of tokens.entries()) {
        if (text === ")" || text === "]") {
            level -= 1;
        }
        if (text === "(" || text === "[") {
            level += 1;
        }
        if (level > NESTING_LEVELS_MAX) {
            throw new FormulaError(
                `Formula must have at most ${NESTING_LEVELS_MAX} levels of parentheses, so move a part to another field.`,
                { first: index, last: index },
            );
        }
    }
}

// recursive descent parser, https://en.wikipedia.org/wiki/Recursive_descent_parser
class Parser {
    private index = 0; // of the next token
    private aggregateName: string | undefined; // of the one around the next token

    constructor(
        private readonly formula: string,
        private readonly tokens: readonly Token[],
    ) {}

    readFormula(): FormulaNode {
        const node = this.readOr();
        const rest = this.tokens.at(this.index);
        if (rest === undefined) {
            return node;
        }
        if (rest.text === ")") {
            throw this.buildError("Formula must open its parenthesis.", this.index);
        }
        throw this.buildOperatorError(rest);
    }

    private readOr(): FormulaNode {
        const start = this.index;
        let node = this.readAnd();
        for (let operator = this.take("or"); operator !== null; operator = this.take("or")) {
            node = this.buildNode(start, { kind: "logic", operator, left: node, right: this.readAnd() });
        }
        return node;
    }

    private readAnd(): FormulaNode {
        const start = this.index;
        let node = this.readNot();
        for (let operator = this.take("and"); operator !== null; operator = this.take("and")) {
            node = this.buildNode(start, { kind: "logic", operator, left: node, right: this.readNot() });
        }
        return node;
    }

    private readNot(): FormulaNode {
        const start = this.index;
        if (this.take("not") !== null) {
            return this.buildNode(start, { kind: "not", part: this.readNot() });
        }
        return this.readComparison();
    }

    private readComparison(): FormulaNode {
        const start = this.index;
        const left = this.readSum();
        const operator = this.take(...COMPARISON_OPERATORS);
        if (operator === null) {
            return left;
        }
        const right = this.readSum();
        const node = this.buildNode(start, { kind: "comparison", operator, left, right });
        const nextOperator = this.take(...COMPARISON_OPERATORS);
        if (nextOperator === null) {
            return node;
        }
        const next = this.readSum();
        const { source } = this.buildNode(start, node); // all three parts
        const example = `${node.source} and ${right.source} ${nextOperator} ${next.source}`;
        throw this.buildError(
            `${quotePart(source)} must be two comparisons, such as ${example}.`,
            start,
            this.index - 1,
        );
    }

    private readSum(): FormulaNode {
        const start = this.index;
        let node = this.readProduct();
        for (let operator = this.take("+", "-"); operator !== null; operator = this.take("+", "-")) {
            node = this.buildNode(start, { kind: "arithmetic", operator, left: node, right: this.readProduct() });
        }
        return node;
    }

    private readProduct(): FormulaNode {
        const start = this.index;
        let node = this.readFactor();
        for (let operator = this.take("*", "/"); operator !== null; operator = this.take("*", "/")) {
            node = this.buildNode(start, { kind: "arithmetic", operator, left: node, right: this.readFactor() });
        }
        return node;
    }

    // as in mathematics: `-2 ^ 2` is -4, and `2 ^ 3 ^ 2` is `2 ^ (3 ^ 2)`
    private readFactor(): FormulaNode {
        const start = this.index;
        if (this.take("-") !== null) {
            return this.buildNode(start, { kind: "negation", part: this.readFactor() });
        }
        const base = this.readOperand();
        const operator = this.take("^");
        if (operator === null) {
            return base;
        }
        return this.buildNode(start, { kind: "arithmetic", operator, left: base, right: this.readFactor() });
    }

    private readOperand(): FormulaNode {
        const start = this.index;
        const token = this.tokens.at(start);
        if (token === undefined) {
            throw this.buildError("Formula must end with a field or a value.", start - 1);
        }
        this.index += 1;
        switch (token.kind) {
            case "number":
                return this.buildNode(start, { kind: "number", number: Number(token.text) });
            case "text":
                return this.buildNode(start, { kind: "text", text: token.content });
            case "boolean":
                return this.buildNode(start, { kind: "boolean", isTrue: token.text.toLowerCase() === "true" });
            case "key":
                return this.buildNode(start, { kind: "field", path: this.readPath(token.key) });
            case "self":
                return this.buildNode(start, { kind: "self" });
            case "function":
                return this.readFunction(start, token.definition);
            case "sign": {
                if (token.text !== "(") {
                    throw this.buildError(`Formula must have a field or a value before '${token.text}'.`, start);
                }
                const node = this.readOr();
                this.closeParenthesis(start);
                return this.buildNode(start, node);
            }
            case "word": {
                const message =
                    token.text.toLowerCase() === "not"
                        ? `'${token.text}' must be in parentheses after an operator, such as (not isMember).`
                        : `Formula must have a field or a value before '${token.text}'.`;
                throw this.buildError(message, start);
            }
            case "reserved":
                throw this.buildReservedError(token.text, start);
            case "dot":
                throw this.buildDotError(start);
            case "bracket":
                throw this.buildBracketError(token.text, start);
            case "colon":
                throw this.buildColonError(start);
            case "unclosed":
                throw this.buildUnclosedError(token.text, start);
            case "unknown":
                throw this.buildUnknownError(token.text, start);
            default:
                return token satisfies never;
        }
    }

    // the next token is after the first key
    private readPath(firstKey: string): FieldPath {
        const start = this.index - 1;
        let path: FieldPath = [firstKey];
        for (let sign = this.tokens.at(this.index); sign !== undefined; sign = this.tokens.at(this.index)) {
            if (sign.kind === "dot") {
                this.index += 1;
                path = [...path, this.readKeyAfterDot()];
            } else if (sign.text === "[") {
                path = [...path, this.readItem(start)];
            } else {
                break;
            }
        }
        return path;
    }

    // the next token is the `[`, and the path to the list starts at `start`
    private readItem(start: number): IndexStep | LookupStep {
        const openIndex = this.index;
        const first = readLiteralPart(this.tokens, openIndex + 1);
        if (first?.value.kind === "number" && this.tokens.at(first.next)?.text === "]") {
            this.index = first.next + 1;
            const { number } = first.value;
            if (!Number.isInteger(number)) {
                const message = `The index of ${this.quoteTokens(start, first.next)} must be an integer.`;
                throw this.buildError(message, openIndex, first.next);
            }
            return { kind: "index", index: number };
        }
        const conditions: LookupCondition[] = [];
        do {
            this.index += 1; // the `[` or the comma
            conditions.push(this.readCondition(start, openIndex));
        } while (this.tokens.at(this.index)?.text === ",");
        const end = this.tokens.at(this.index);
        if (end === undefined) {
            throw this.buildError("Formula must close its bracket.", openIndex);
        }
        if (end.text !== "]") {
            throw this.buildError(`Formula must have a comma or ']' before ${quotePart(end.text)}.`, this.index);
        }
        this.index += 1;
        return { kind: "lookup", conditions };
    }

    // a field of the item and its value, as `name: "Coffee"`
    private readCondition(start: number, openIndex: number): LookupCondition {
        const name = this.tokens.at(this.index);
        const sign = this.tokens.at(this.index + 1);
        if (name?.kind === "unclosed") {
            throw this.buildUnclosedError(name.text, this.index);
        }
        if (name?.kind === "key" && (sign?.text === "==" || sign?.text === "=")) {
            throw this.buildError(`'${sign.text}' must be ':' in brackets.`, this.index + 1);
        }
        if (name?.kind !== "key" || sign?.kind !== "colon") {
            throw this.buildItemError(start, openIndex);
        }
        this.index += 2;
        const literal = readLiteralPart(this.tokens, this.index);
        if (literal !== undefined) {
            this.index = literal.next;
            return { key: name.key, value: literal.value };
        }
        const token = this.tokens.at(this.index);
        switch (token?.kind) {
            case "key":
                this.index += 1;
                return { key: name.key, value: { kind: "field", path: this.readPath(token.key) } };
            case "self":
            case "word":
            case "reserved":
                throw this.buildReservedError(token.text, this.index);
            case "unclosed":
                throw this.buildUnclosedError(token.text, this.index);
            default:
                throw this.buildError("Formula must have a field or a value after ':'.", this.index - 1);
        }
    }

    private buildItemError(start: number, openIndex: number): FormulaError {
        const closeIndex = this.tokens.findIndex(({ text }, index) => index > openIndex && text === "]");
        if (closeIndex === -1) {
            return this.buildError("Formula must close its bracket.", openIndex);
        }
        const name = this.quoteTokens(start, closeIndex);
        const message =
            closeIndex === openIndex + 1
                ? `${name} must name an item, such as 0 for the first one.`
                : `${name} must have an index, or a field and its value, such as name: "Coffee".`;
        return this.buildError(message, openIndex, closeIndex);
    }

    private quoteTokens(first: number, last: number): string {
        return quotePart(this.formula.slice(this.tokens[first].start, this.tokens[last].end));
    }

    private readKeyAfterDot(): string {
        const token = this.tokens.at(this.index);
        switch (token?.kind) {
            case "key":
                this.index += 1;
                return token.key;
            case "self":
            case "word":
            case "boolean":
            case "reserved":
                throw this.buildReservedError(token.text, this.index);
            case "unclosed":
                throw this.buildUnclosedError(token.text, this.index);
            default:
                throw this.buildError("Formula must have a field after '.'.", this.index - 1);
        }
    }

    private readFunction(start: number, definition: FormulaFunction): FormulaNode {
        switch (definition.kind) {
            case "number":
                return this.readCall(start, definition);
            case "aggregate":
                return this.readAggregate(start, definition);
            case "if":
                return this.readIf(start, definition);
            default:
                return definition satisfies never;
        }
    }

    // one inside another would work out the whole list again for each item
    private readAggregate(start: number, definition: AggregateFunction): FormulaNode {
        const { name } = definition;
        if (this.aggregateName !== undefined) {
            const message = `'${name}' must not be inside '${this.aggregateName}', so move it to another field.`;
            throw this.buildError(message, start);
        }
        this.aggregateName = name;
        const [part] = this.readArguments(start, definition, 1);
        this.aggregateName = undefined;
        return this.buildNode(start, { kind: "aggregate", definition, part });
    }

    private readCall(start: number, definition: NumberFunction): FormulaNode {
        const { parameters } = definition;
        const neededParameters = parameters.filter(({ defaultValue }) => defaultValue === undefined);
        const parts = this.readArguments(start, definition, parameters.length);
        if (parts.length < neededParameters.length) {
            throw this.buildCallError(start, definition);
        }
        return this.buildNode(start, { kind: "call", definition, arguments: parts });
    }

    private readIf(start: number, definition: IfFunction): FormulaNode {
        const parts = this.readArguments(start, definition, Infinity);
        if (parts.length < 2) {
            throw this.buildCallError(start, definition);
        }
        const cases: IfCase[] = [];
        for (let i = 0; i + 1 < parts.length; i += 2) {
            cases.push({ condition: parts[i], result: parts[i + 1] });
        }
        const otherwise = parts.length % 2 === 1 ? parts.at(-1) : undefined;
        return this.buildNode(start, { kind: "if", cases, otherwise });
    }

    private readArguments(start: number, definition: FormulaFunction, countMax: number): FormulaNode[] {
        const openIndex = this.index;
        this.take("(");
        const parts = [this.readOr()];
        while (this.take(",") !== null) {
            if (parts.length === countMax) {
                throw this.buildCallError(start, definition);
            }
            parts.push(this.readOr());
        }
        this.closeParenthesis(openIndex);
        return parts;
    }

    // too many or too few arguments
    private buildCallError(start: number, definition: FormulaFunction): FormulaError {
        const { name, example } = definition;
        const message = `'${name}' must have the form ${name}${writeArguments(definition)}, such as ${example}.`;
        return this.buildError(message, start, this.index - 1);
    }

    private closeParenthesis(openIndex: number): void {
        if (this.take(")") !== null) {
            return;
        }
        const token = this.tokens.at(this.index);
        if (token === undefined) {
            throw this.buildError("Formula must close its parenthesis.", openIndex);
        }
        throw this.buildOperatorError(token);
    }

    // two parts side by side
    private buildOperatorError(token: Token): FormulaError {
        const previousIndex = this.index - 1;
        const previous = this.tokens[previousIndex];
        if (token.text === "(" && previous.kind === "key") {
            const message = `'${previous.text}' must be a function to be before '(', such as ${FUNCTIONS[0].name}.`;
            return this.buildError(message, previousIndex);
        }
        if (token.text === ",") {
            const message = "Formula must have a comma only in a function, and a point in a number.";
            return this.buildError(message, this.index);
        }
        switch (token.kind) {
            case "unclosed":
                return this.buildUnclosedError(token.text, this.index);
            case "unknown":
                return this.buildUnknownError(token.text, this.index);
            case "dot":
                return this.buildDotError(this.index);
            case "bracket":
                return this.buildBracketError(token.text, this.index);
            case "colon":
                return this.buildColonError(this.index);
            default:
                return this.buildError(`Formula must have an operator before ${quotePart(token.text)}.`, this.index);
        }
    }

    private buildReservedError(text: string, index: number): FormulaError {
        return this.buildError(`'${text}' must be written as ${writeKey(text)} to name a field.`, index);
    }

    private buildDotError(index: number): FormulaError {
        return this.buildError("'.' must be between an object and its field, such as size.width.", index);
    }

    private buildBracketError(text: string, index: number): FormulaError {
        const message = text === "[" ? "'[' must be after a list, such as lines[0]." : "Formula must open its bracket.";
        return this.buildError(message, index);
    }

    private buildColonError(index: number): FormulaError {
        const message = "':' must be between a field and its value in brackets, such as lines[name: \"Coffee\"].";
        return this.buildError(message, index);
    }

    private buildUnclosedError(text: string, index: number): FormulaError {
        return this.buildError(`Formula must close its ${text.startsWith("{") ? "brace" : "quote"}.`, index);
    }

    private buildUnknownError(text: string, index: number): FormulaError {
        if (text === "=" && index === 0) {
            return this.buildError("Formula must not start with '='.", index); // as in Excel
        }
        const operator = findFormulaOperator(text);
        const message =
            operator === undefined ? `Formula must not contain '${text}'.` : `'${text}' must be '${operator}'.`;
        return this.buildError(message, index);
    }

    private buildError(message: string, first: number, last = first): FormulaError {
        return new FormulaError(message, first < 0 ? undefined : { first, last }); // an empty formula has no token
    }

    // the sign or word when it is the next token, which is then read
    private take<Sign extends string>(...signs: readonly Sign[]): Sign | null {
        const token = this.tokens.at(this.index);
        const text = token?.kind === "sign" || token?.kind === "word" ? token.text.toLowerCase() : undefined;
        const sign = signs.find((known) => known === text);
        if (sign === undefined) {
            return null;
        }
        this.index += 1;
        return sign;
    }

    private buildNode(start: number, content: NodeContent): FormulaNode {
        const span: TokenSpan = { first: start, last: this.index - 1 };
        const source = this.formula.slice(this.tokens[span.first].start, this.tokens[span.last].end);
        return { ...content, source, span };
    }
}
