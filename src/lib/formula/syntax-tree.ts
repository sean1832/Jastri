import { FormulaError } from "./formula-error";
import type { TokenSpan } from "./formula-error";
import { FUNCTION_EXAMPLES, FUNCTION_NAMES, readTokens } from "./tokens";
import type { FunctionName, Token } from "./tokens";

/** Largest number of characters in a formula on one line, as a file from someone else must not freeze the app. */
export const FORMULA_LENGTH_MAX = 2000;
const NESTING_LEVELS_MAX = 10; // parentheses inside each other, those of functions too

/** Sign between two parts of a calculation. */
export type ArithmeticSign = "+" | "-" | "*" | "/" | "^";

interface NumberNode {
    readonly kind: "number";
    readonly number: number;
}

interface FieldNode {
    readonly kind: "field";
    readonly key: string;
}

interface NegationNode {
    readonly kind: "negation";
    readonly part: FormulaNode;
}

interface ArithmeticNode {
    readonly kind: "arithmetic";
    readonly sign: ArithmeticSign;
    readonly left: FormulaNode;
    readonly right: FormulaNode;
}

interface SquareRootNode {
    readonly kind: "squareRoot";
    readonly part: FormulaNode;
}

interface RoundNode {
    readonly kind: "round";
    readonly part: FormulaNode;
    /** Number of decimals to keep. Undefined for none. */
    readonly decimals?: FormulaNode;
}

/** One kind of calculation in a formula. */
type NodeContent = NumberNode | FieldNode | NegationNode | ArithmeticNode | SquareRootNode | RoundNode;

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

function requireNesting(tokens: readonly Token[]): void {
    let level = 0;
    for (const [index, { text }] of tokens.entries()) {
        if (text === ")") {
            level -= 1;
        }
        if (text === "(") {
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

    constructor(
        private readonly formula: string,
        private readonly tokens: readonly Token[],
    ) {}

    readFormula(): FormulaNode {
        const node = this.readSum();
        const rest = this.tokens.at(this.index);
        if (rest === undefined) {
            return node;
        }
        if (rest.text === ")") {
            throw this.buildError("Formula must open its parenthesis.", this.index);
        }
        throw this.buildSignError(rest);
    }

    private readSum(): FormulaNode {
        const start = this.index;
        let node = this.readProduct();
        for (let sign = this.take("+", "-"); sign !== null; sign = this.take("+", "-")) {
            node = this.buildNode(start, { kind: "arithmetic", sign, left: node, right: this.readProduct() });
        }
        return node;
    }

    private readProduct(): FormulaNode {
        const start = this.index;
        let node = this.readFactor();
        for (let sign = this.take("*", "/"); sign !== null; sign = this.take("*", "/")) {
            node = this.buildNode(start, { kind: "arithmetic", sign, left: node, right: this.readFactor() });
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
        const sign = this.take("^");
        if (sign === null) {
            return base;
        }
        return this.buildNode(start, { kind: "arithmetic", sign, left: base, right: this.readFactor() });
    }

    private readOperand(): FormulaNode {
        const start = this.index;
        const token = this.tokens.at(start);
        if (token === undefined) {
            throw this.buildError("Formula must end with a field or a number.", start - 1);
        }
        this.index += 1;
        switch (token.kind) {
            case "number":
                return this.buildNode(start, { kind: "number", number: Number(token.text) });
            case "key":
                return this.buildNode(start, { kind: "field", key: token.key });
            case "function":
                return this.readCall(start, token.name);
            case "sign": {
                if (token.text !== "(") {
                    throw this.buildError(`Formula must have a field or a number before ${token.text}`, start);
                }
                const node = this.readSum();
                this.closeParenthesis(start);
                return this.buildNode(start, node);
            }
            case "reserved":
                throw this.buildError(`${token.text} must be in double quotes to name a field.`, start);
            case "unclosed":
                throw this.buildError("Formula must close its quote.", start);
            case "unknown":
                throw this.buildError(`Formula must not contain ${token.text}`, start);
            default:
                return token satisfies never;
        }
    }

    private readCall(start: number, name: FunctionName): FormulaNode {
        const openIndex = this.index;
        this.take("(");
        const part = this.readSum();
        switch (name) {
            case "sqrt":
                if (this.take(",") !== null) {
                    const message = `sqrt must have one number, such as ${FUNCTION_EXAMPLES.sqrt}.`;
                    throw this.buildError(message, start, this.index - 1);
                }
                this.closeParenthesis(openIndex);
                return this.buildNode(start, { kind: "squareRoot", part });
            case "round": {
                const decimals = this.take(",") === null ? undefined : this.readSum();
                if (this.take(",") !== null) {
                    const message = `round must have a number and its decimals, such as ${FUNCTION_EXAMPLES.round}.`;
                    throw this.buildError(message, start, this.index - 1);
                }
                this.closeParenthesis(openIndex);
                return this.buildNode(start, { kind: "round", part, decimals });
            }
            default:
                return name satisfies never;
        }
    }

    private closeParenthesis(openIndex: number): void {
        if (this.take(")") !== null) {
            return;
        }
        const token = this.tokens.at(this.index);
        if (token === undefined) {
            throw this.buildError("Formula must close its parenthesis.", openIndex);
        }
        throw this.buildSignError(token);
    }

    // two parts side by side
    private buildSignError(token: Token): FormulaError {
        const previousIndex = this.index - 1;
        const previous = this.tokens[previousIndex];
        if (token.text === "(" && previous.kind === "key") {
            const message = `${previous.text} must be a function to be before (, such as ${FUNCTION_NAMES[0]}.`;
            return this.buildError(message, previousIndex);
        }
        if (token.text === ",") {
            const message = "Formula must have a comma only in a function, and a point in a number.";
            return this.buildError(message, this.index);
        }
        switch (token.kind) {
            case "unclosed":
                return this.buildError("Formula must close its quote.", this.index);
            case "unknown":
                return this.buildError(`Formula must not contain ${token.text}`, this.index);
            default:
                return this.buildError(`Formula must have a sign before ${token.text}`, this.index);
        }
    }

    private buildError(message: string, first: number, last = first): FormulaError {
        return new FormulaError(message, first < 0 ? undefined : { first, last }); // an empty formula has no token
    }

    // the sign when it is the next token, which is then read
    private take<Sign extends string>(...signs: readonly Sign[]): Sign | null {
        const token = this.tokens.at(this.index);
        const sign = token?.kind === "sign" ? signs.find((known) => known === token.text) : undefined;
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
