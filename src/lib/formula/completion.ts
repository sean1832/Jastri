import type { FormulaFunction } from "./functions";
import { isOperandEnd, isOperator, readTokens } from "./tokens";
import type { Token } from "./tokens";

const WORD_BEFORE_CARET = /[\p{L}_][\p{L}\p{N}_]*$/u;
const WORD_AFTER_CARET = /^[\p{L}\p{N}_]*/u;
const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** Part of a formula that a picked name takes the place of. */
export interface Completion {
    /** Offset in the formula. */
    readonly start: number;
    /** Offset after the last character. The same as the start when nothing is typed yet. */
    readonly end: number;
    /** What the user typed of the name, without quotes. */
    readonly query: string;
}

/** Function that the caret is inside of. */
export interface Call {
    readonly definition: FormulaFunction;
    /** Offset of the name in the formula. */
    readonly start: number;
    /** Number of the argument at the caret, counted from 0. Too large when the formula has too many. */
    readonly argumentIndex: number;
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
    const last = readTokens(before).at(-1);
    if (last?.kind === "unclosed" && last.text.startsWith("'")) {
        return null; // inside a text
    }
    const wordEnd = caret + (WORD_AFTER_CARET.exec(after)?.[0].length ?? 0);
    const start = findNameStart(before, names);
    if (start !== undefined) {
        const typed = before.slice(start);
        return { start, end: findQuoteEnd(typed, after, caret) ?? wordEnd, query: dropQuotes(typed) };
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
 * @returns Key or `self` with its place, quotes included. Undefined when the caret touches none.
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
    const openCalls: (Call | null)[] = []; // null for parentheses without a function
    let previous: Token | undefined;
    for (const token of readTokens(text)) {
        if (token.end > caret) {
            break;
        }
        const call = openCalls.at(-1);
        if (token.text === "(") {
            const named = previous?.kind === "function" ? previous : undefined;
            openCalls.push(named ? { definition: named.definition, start: named.start, argumentIndex: 0 } : null);
        } else if (token.text === ")") {
            openCalls.pop();
        } else if (token.text === "," && call) {
            openCalls[openCalls.length - 1] = { ...call, argumentIndex: call.argumentIndex + 1 };
        }
        previous = token;
    }
    return openCalls.findLast((call) => call !== null) ?? null;
}

// start of a name that is typed up to the caret, its signs and spaces included. Undefined for a plain word
function findNameStart(before: string, names: readonly string[]): number | undefined {
    const lowerNames = names.map((name) => name.toLowerCase());
    const lengthMax = lowerNames.reduce((longest, name) => Math.max(longest, name.length), 0);
    const startMin = Math.max(0, before.length - lengthMax - 1); // one more for the opening quote
    for (let start = startMin; start < before.length; start++) {
        const isWordStart = start === 0 || !WORD_CHARACTER.test(before[start - 1]);
        if (!isWordStart || /[\s)]/.test(before[start])) {
            continue;
        }
        const typed = before.slice(start);
        const query = dropQuotes(typed).toLowerCase();
        const isOnTheWay = query !== "" && lowerNames.some((name) => name.startsWith(query));
        if ((typed === '"' || isOnTheWay) && takesValue(before.slice(0, start))) {
            return start;
        }
    }
    return undefined;
}

// whether a field, a number, or a function can come after a text
function takesValue(before: string): boolean {
    return !isOperandEnd(readTokens(before).at(-1));
}

// offset after the closing quote of a name that is open at the caret
function findQuoteEnd(typed: string, after: string, caret: number): number | undefined {
    const isOpen = typed.split('"').length % 2 === 0;
    const end = isOpen ? after.split("\n")[0].indexOf('"') : -1;
    return end === -1 ? undefined : caret + end + 1;
}

function dropQuotes(typed: string): string {
    return typed.replaceAll('"', "");
}
