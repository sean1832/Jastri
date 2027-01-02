import { FormulaError } from "./formula-error";
import { IF_FUNCTION } from "./functions";
import { readSyntaxTree } from "./syntax-tree";
import { isOperandEnd, readTokens } from "./tokens";
import type { Token } from "./tokens";

const INDENTATION_LENGTH = 2; // spaces
// the last calculated first
const JOINING_OPERATORS: readonly (readonly string[])[] = [["or"], ["and"]];
const SPLIT_OPERATORS: readonly (readonly string[])[] = [
    ...JOINING_OPERATORS,
    ["<", "<=", ">", ">=", "==", "!="],
    ["+", "-"],
    ["*", "/"],
    ["^"],
];

/** Tokens between two operators or commas. */
interface Part {
    /** Operator or comma before the part. Undefined for the first one. */
    readonly sign?: Token;
    readonly tokens: Token[];
}

/**
 * Formula on one line, as the sidecar keeps it.
 *
 * @param text - Formula as typed, over any number of lines.
 * @returns Formula with one space around each operator. One with a mistake keeps its spaces, as they may have a meaning.
 */
export function writeOnOneLine(text: string): string {
    const line = text.trim().replace(/\s*[\r\n]\s*/g, " ");
    if (!isReadable(line)) {
        return line;
    }
    const spacedLine = writeTokens(readTokens(line));
    return isReadable(spacedLine) ? spacedLine : line; // the spaces can make it too long
}

/**
 * Formula over as many lines as it needs. The same formula and length always give the same lines.
 *
 * @param formula - Formula on one line.
 * @param lineLength - Largest number of characters in a line. A single long name can take more.
 * @returns Text with `\n` as line ending. A formula with a mistake stays as it is.
 */
export function layOutFormula(formula: string, lineLength: number): string {
    return isReadable(formula) ? layOut(readTokens(formula), 0, 0, lineLength) : formula;
}

/**
 * Spaces at the start of a line.
 *
 * @param levels - Number of parentheses around the line.
 * @returns Spaces.
 */
export function buildIndentation(levels: number): string {
    return " ".repeat(INDENTATION_LENGTH * levels);
}

function isReadable(formula: string): boolean {
    try {
        readSyntaxTree(formula);
        return true;
    } catch (error) {
        if (error instanceof FormulaError) {
            return false;
        }
        throw error;
    }
}

// the first line starts at `column`, and a line that goes on with an operator at `operatorColumn`
function layOut(tokens: readonly Token[], column: number, operatorColumn: number, lineLength: number): string {
    const line = writeTokens(tokens);
    if (column + line.length <= lineLength) {
        return line;
    }
    const [start] = tokens;
    const isNegated = start.kind === "word"; // `not` is for all that comes before the next `and` or `or`
    for (const operators of isNegated ? JOINING_OPERATORS : SPLIT_OPERATORS) {
        const [first, ...rest] = splitTokens(tokens, operators);
        if (rest.length > 0) {
            const nextColumn = operatorColumn + INDENTATION_LENGTH; // after the operator and its space
            const lines = rest.map((part) => {
                return `${part.sign?.text} ${layOut(part.tokens, nextColumn, nextColumn, lineLength)}`;
            });
            const firstLine = layOut(first.tokens, column, nextColumn, lineLength);
            return [firstLine, ...lines].join(startLine(operatorColumn));
        }
    }
    if (isNegated) {
        return `${start.text} ${layOut(tokens.slice(1), column + start.text.length + 1, operatorColumn, lineLength)}`;
    }
    if (start.text === "-") {
        return `-${layOut(tokens.slice(1), column, operatorColumn, lineLength)}`;
    }
    const openIndex = start.kind === "function" ? 1 : 0;
    if (tokens.at(openIndex)?.text !== "(") {
        return line; // a name that is longer than a line
    }
    const innerColumn = column + INDENTATION_LENGTH;
    const parts = splitTokens(tokens.slice(openIndex + 1, -1), [","]);
    const isIf = start.kind === "function" && start.definition === IF_FUNCTION;
    const lines = (isIf ? joinCases(parts, lineLength - innerColumn) : parts).map((part) => {
        return layOut(part.tokens, innerColumn, innerColumn, lineLength);
    });
    const name = start.kind === "function" ? start.text : "";
    return `${name}(${startLine(innerColumn)}${lines.join(`,${startLine(innerColumn)}`)}${startLine(column)})`;
}

// each condition of an `if` on one line with its result, where both fit
function joinCases(parts: readonly Part[], lineLength: number): readonly Part[] {
    const joined: Part[] = [];
    for (let i = 0; i < parts.length; i += 2) {
        const pair = parts.slice(i, i + 2);
        const tokens = pair.flatMap(({ sign, tokens: own }, index) => (index === 1 && sign ? [sign, ...own] : own));
        const isFitting = writeTokens(tokens).length + 1 <= lineLength; // and the comma after it
        joined.push(...(isFitting ? [{ tokens }] : pair));
    }
    return joined;
}

function startLine(column: number): string {
    return `\n${" ".repeat(column)}`;
}

// only at the signs that are not inside parentheses or brackets, and not at a minus before a value
function splitTokens(tokens: readonly Token[], signs: readonly string[]): readonly Part[] {
    const parts: Part[] = [{ tokens: [] }];
    let level = 0;
    for (const [index, token] of tokens.entries()) {
        if (level === 0 && signs.includes(token.text.toLowerCase()) && isOperandEnd(tokens[index - 1])) {
            parts.push({ sign: token, tokens: [] });
            continue;
        }
        if (token.text === "(" || token.text === "[") {
            level += 1;
        }
        if (token.text === ")" || token.text === "]") {
            level -= 1;
        }
        parts[parts.length - 1].tokens.push(token);
    }
    return parts;
}

function writeTokens(tokens: readonly Token[]): string {
    let line = "";
    for (const [index, token] of tokens.entries()) {
        line += hasSpaceBefore(tokens, index) ? ` ${token.text}` : token.text;
    }
    return line;
}

function hasSpaceBefore(tokens: readonly Token[], index: number): boolean {
    const previous = tokens.at(index - 1);
    if (index === 0 || previous === undefined || previous.text === "(" || previous.kind === "function") {
        return false;
    }
    if (previous.kind === "dot" || previous.text === "[") {
        return false;
    }
    const isAfterNegation = previous.text === "-" && !isOperandEnd(tokens[index - 2]);
    return !isAfterNegation && ![")", ",", ".", "[", "]", ":"].includes(tokens[index].text);
}
