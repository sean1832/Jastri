import type { FormulaFunction, IfFunction } from "./functions";
import { findFieldKey, isOperandEnd, isOperator, readTokens } from "./tokens";
import type { Token } from "./tokens";

const WORD_BEFORE_CARET = /[\p{L}_][\p{L}\p{N}_]*$/u;
const WORD_AFTER_CARET = /^[\p{L}\p{N}_]*/u;
const REST_OF_BRACES = /^(?:[^{}\r\n]|\}\})*\}/; // not up to those of the next key
const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** Part of a formula that a picked name takes the place of. */
export interface Completion {
    /** Offset in the formula. */
    readonly start: number;
    /** Offset after the last character. The same as the start when nothing is typed yet. */
    readonly end: number;
    /** What the user typed of the name, without braces or quotes. */
    readonly query: string;
}

/** Function that the caret is inside of. */
export interface Call {
    readonly definition: FormulaFunction | IfFunction;
    /** Offset of the name in the formula. */
    readonly start: number;
    /** Number of the argument at the caret, counted from 0. Too large when the formula has too many. */
    readonly argumentIndex: number;
    /** Number of arguments up to the closing parenthesis. One more than the commas, so at least 1. */
    readonly argumentCount: number;
}

/**
 * Part of a formula to complete at the caret.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @param names - Names that can come next. They tell that `unit-pr` is the start of one key, and not a minus.
 * @returns Part to complete. Null where an operator must come.
 */
export function findCompletion(text: string, caret: number, names: readonly string[]): Completion | null {
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    if (findOpenText(text, caret) !== null) {
        return null;
    }
    const last = readTokens(before).at(-1);
    const wordEnd = caret + (WORD_AFTER_CARET.exec(after)?.[0].length ?? 0);
    const start = findNameStart(before, names);
    if (start !== undefined) {
        const typed = before.slice(start);
        return { start, end: findBraceEnd(typed, after, caret) ?? wordEnd, query: readTypedKey(typed) };
    }
    const word = WORD_BEFORE_CARET.exec(before);
    const wordStart = word?.index ?? caret;
    const isFinished = word !== null && (last?.kind === "word" || last?.kind === "boolean"); // `not`, `true`
    if (isFinished || !takesValue(before.slice(0, wordStart))) {
        return null;
    }
    return word === null ? { start: caret, end: caret, query: "" } : { start: wordStart, end: wordEnd, query: word[0] };
}

/**
 * Text in quotes around the caret, to complete.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @returns Text with its quotes. Its query is the part before the caret. Null outside a text.
 */
export function findOpenText(text: string, caret: number): Completion | null {
    const last = readTokens(text.slice(0, caret)).at(-1);
    if (last?.kind !== "unclosed" || last.text.startsWith("{")) {
        return null;
    }
    const { start } = last;
    const [quote] = last.text;
    const whole = readTokens(text).find((token) => token.start === start);
    const end = whole?.kind === "text" ? whole.end : caret;
    return { start, end, query: last.text.slice(1).replaceAll(quote + quote, quote) };
}

/**
 * Field that is compared with what comes next, as in `status == `.
 *
 * @param text - Formula as typed.
 * @param start - Offset where the other side starts.
 * @param ownKey - Key of the field with the formula.
 * @returns Key of the field. Undefined where no `==` or `!=` after a field comes before.
 */
export function findComparedKey(text: string, start: number, ownKey: string): string | undefined {
    const [field, operator] = readTokens(text.slice(0, start)).slice(-2);
    const isCompared = operator?.text === "==" || operator?.text === "!=";
    return isCompared ? findFieldKey(field, ownKey) : undefined;
}

/**
 * Whether a field or a value is missing at the caret, as after the operator of `price * `.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @returns Whether one must come and none follows.
 */
export function isValueMissing(text: string, caret: number): boolean {
    if (!takesValue(text.slice(0, caret))) {
        return false;
    }
    const next = readTokens(text).find(({ start }) => start >= caret);
    if (next === undefined || next.text === ")" || next.text === ",") {
        return true;
    }
    return isOperator(next) && !["-", "not"].includes(next.text.toLowerCase()); // these two can be before a value
}

/**
 * Names that hold the typed text, those that start with it first.
 *
 * @param choices - Choices, each with its name.
 * @param query - What the user typed of the name. The case does not matter.
 * @returns Choices that match, in their order.
 */
export function findMatches<Choice extends { readonly name: string }>(
    choices: readonly Choice[],
    query: string,
): readonly Choice[] {
    const typed = query.toLowerCase();
    const starting = choices.filter(({ name }) => name.toLowerCase().startsWith(typed));
    const holding = choices.filter(({ name }) => name.toLowerCase().indexOf(typed) > 0);
    return [...starting, ...holding];
}

/**
 * Field at the caret.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @returns Key or `self` with its place, braces included. Undefined when the caret touches none.
 */
export function findFieldAt(text: string, caret: number): Extract<Token, { kind: "key" | "self" }> | undefined {
    for (const token of readTokens(text)) {
        if ((token.kind === "key" || token.kind === "self") && token.start <= caret && caret <= token.end) {
            return token;
        }
    }
    return undefined;
}

/**
 * Innermost function around the caret.
 *
 * @param text - Formula as typed. Its last parentheses may be missing.
 * @param caret - Offset of the caret.
 * @returns Function with the argument at the caret. Null outside the parentheses of a function.
 */
export function findCallAt(text: string, caret: number): Call | null {
    const tokens = readTokens(text);
    const openIndexes: number[] = []; // of the parentheses around the caret
    for (const [index, token] of tokens.entries()) {
        if (token.end > caret) {
            break;
        }
        if (token.text === "(") {
            openIndexes.push(index);
        }
        if (token.text === ")") {
            openIndexes.pop();
        }
    }
    const openIndex = openIndexes.findLast((index) => tokens.at(index - 1)?.kind === "function" && index > 0);
    const named = openIndex === undefined ? undefined : tokens[openIndex - 1];
    if (openIndex === undefined || named?.kind !== "function") {
        return null;
    }
    const commas = findCommas(tokens, openIndex);
    return {
        definition: named.definition,
        start: named.start,
        argumentIndex: commas.filter(({ end }) => end <= caret).length,
        argumentCount: commas.length + 1,
    };
}

// those between the arguments of one function
function findCommas(tokens: readonly Token[], openIndex: number): readonly Token[] {
    const commas: Token[] = [];
    let level = 0;
    for (const token of tokens.slice(openIndex)) {
        if (token.text === "(") {
            level += 1;
        }
        if (token.text === ")") {
            level -= 1;
        }
        if (level === 0) {
            break;
        }
        if (token.text === "," && level === 1) {
            commas.push(token);
        }
    }
    return commas;
}

// start of a name that is typed up to the caret, its signs and spaces included. Undefined for a plain word
function findNameStart(before: string, names: readonly string[]): number | undefined {
    const lowerNames = names.map((name) => name.toLowerCase());
    const lengthMax = lowerNames.reduce((longest, name) => Math.max(longest, name.length), 0);
    const startMin = Math.max(0, before.length - lengthMax - 1); // one more for the opening brace
    for (let start = startMin; start < before.length; start++) {
        const isWordStart = start === 0 || !WORD_CHARACTER.test(before[start - 1]);
        if (!isWordStart || /[\s)]/.test(before[start])) {
            continue;
        }
        const typed = before.slice(start);
        const query = readTypedKey(typed).toLowerCase();
        const isOnTheWay = query !== "" && lowerNames.some((name) => name.startsWith(query));
        if ((typed === "{" || isOnTheWay) && takesValue(before.slice(0, start))) {
            return start;
        }
    }
    return undefined;
}

// whether a field, a number, or a function can come after a text
function takesValue(before: string): boolean {
    return !isOperandEnd(readTokens(before).at(-1));
}

// offset after the closing brace of a key that is open at the caret
function findBraceEnd(typed: string, after: string, caret: number): number | undefined {
    const rest = typed.startsWith("{") ? REST_OF_BRACES.exec(after) : null;
    return rest === null ? undefined : caret + rest[0].length;
}

// key without its opening brace
function readTypedKey(typed: string): string {
    return typed.startsWith("{") ? typed.slice(1).replaceAll("}}", "}") : typed;
}
