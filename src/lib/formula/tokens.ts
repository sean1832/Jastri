import { findFunction } from "./functions";
import type { FormulaFunction } from "./functions";

// As in SQL, a key that is not a plain word is in double quotes, such as `"unit-price" * quantity`. A quote inside is
// written twice. A text in single quotes has no use yet.
const KEY_SOURCE = String.raw`"(?:[^"\r\n]|"")*"|[\p{L}_][\p{L}\p{N}_]*`;
const PLAIN_KEY_PATTERN = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const TOKEN_PATTERN = new RegExp(
    [
        String.raw`\s+`,
        `(?<key>${KEY_SOURCE})`,
        String.raw`(?<number>\d+(?:\.\d+)?)`,
        String.raw`(?<sign>[-+*/^(),])`,
        String.raw`(?<unclosed>"[^\r\n]*)`,
        "(?<unknown>.)",
    ].join("|"),
    "gu",
);

/** Word for the field that the formula or the calculation is for. A field of that name is in quotes. */
export const SELF_WORD = "self";
/** Words that are a key only in quotes. Conditions use them, and `null`, `parent`, and `root` are kept for later. */
const RESERVED_WORDS: readonly string[] = ["and", "or", "not", "true", "false", "null", "parent", "root"];

interface TokenPlace {
    /** Text as typed. */
    readonly text: string;
    /** Offset in the formula. */
    readonly start: number;
    /** Offset after the last character. */
    readonly end: number;
}

interface KeyToken extends TokenPlace {
    readonly kind: "key";
    /** Key without quotes. */
    readonly key: string;
}

interface SelfToken extends TokenPlace {
    readonly kind: "self";
}

interface FunctionToken extends TokenPlace {
    readonly kind: "function";
    readonly definition: FormulaFunction;
}

interface PlainToken extends TokenPlace {
    /** A sign is an operator, a parenthesis, or a comma. */
    readonly kind: "number" | "sign" | "reserved" | "unclosed" | "unknown";
}

/** Smallest part of a formula, such as a number or an operator. */
export type Token = KeyToken | SelfToken | FunctionToken | PlainToken;

/**
 * Parts of a formula in order, without the spaces.
 *
 * @param formula - Formula as typed.
 * @returns Tokens. Text that has no meaning is there too.
 */
export function readTokens(formula: string): Token[] {
    const tokens: Token[] = [];
    for (const match of formula.matchAll(TOKEN_PATTERN)) {
        const [text] = match;
        const { groups = {} } = match;
        const place: TokenPlace = { text, start: match.index, end: match.index + text.length };
        if (groups.key !== undefined) {
            tokens.push(readWord(place, formula.slice(place.end)));
        } else if (groups.number !== undefined) {
            tokens.push({ kind: "number", ...place });
        } else if (groups.sign !== undefined) {
            tokens.push({ kind: "sign", ...place });
        } else if (groups.unclosed !== undefined) {
            tokens.push({ kind: "unclosed", ...place });
        } else if (groups.unknown !== undefined) {
            tokens.push({ kind: "unknown", ...place });
        }
    }
    return tokens;
}

function readWord(place: TokenPlace, after: string): Token {
    const { text } = place;
    if (text.startsWith('"')) {
        return { kind: "key", key: text.slice(1, -1).replaceAll('""', '"'), ...place };
    }
    if (text.toLowerCase() === SELF_WORD) {
        return { kind: "self", ...place };
    }
    if (RESERVED_WORDS.includes(text.toLowerCase())) {
        return { kind: "reserved", ...place };
    }
    const definition = findFunction(text);
    if (definition !== undefined && after.trimStart().startsWith("(")) {
        return { kind: "function", definition, ...place }; // else a field may have that name
    }
    return { kind: "key", key: text, ...place };
}

/**
 * Key as a formula names it.
 *
 * @param key - Key of a field.
 * @returns The key, in quotes unless it is a plain word.
 */
export function writeKey(key: string): string {
    if (PLAIN_KEY_PATTERN.test(key) && ![SELF_WORD, ...RESERVED_WORDS].includes(key.toLowerCase())) {
        return key;
    }
    return `"${key.replaceAll('"', '""')}"`;
}

/**
 * Whether a formula uses its own field, by the key or as `self`. It may hold a mistake.
 *
 * @param formula - Formula as typed.
 * @param ownKey - Key of the field with the formula.
 * @returns Whether the field is in the formula.
 */
export function usesOwnField(formula: string, ownKey: string): boolean {
    return readTokens(formula).some((token) => findFieldKey(token, ownKey) === ownKey);
}

/**
 * Key of the field that a part of a formula stands for.
 *
 * @param token - Part of a formula.
 * @param ownKey - Key of the field with the formula, for `self`.
 * @returns Key, undefined for a part that is no field.
 */
export function findFieldKey(token: Token, ownKey: string): string | undefined {
    if (token.kind === "self") {
        return ownKey;
    }
    return token.kind === "key" ? token.key : undefined;
}

/**
 * Formula with the keys of its fields changed, all at once. It may hold a mistake, and nothing else of it changes.
 *
 * @param formula - Formula as typed.
 * @param newKeys - New keys, by the old one.
 * @returns New formula, or the same one when it names none of the keys.
 */
export function renameKeys(formula: string, newKeys: ReadonlyMap<string, string>): string {
    return replaceTokens(formula, (token) => {
        const newKey = token.kind === "key" ? newKeys.get(token.key) : undefined;
        return newKey === undefined ? undefined : writeKey(newKey);
    });
}

/**
 * Formula with numbers in the place of its fields, such as `12.5 * 3`.
 *
 * @param formula - Formula as typed.
 * @param ownKey - Key of the field with the formula.
 * @param findNumber - Gives the number of a field by its key, as text. Undefined for a name that stays.
 * @returns Text for the user. A negative number is in parentheses.
 */
export function fillInNumbers(
    formula: string,
    ownKey: string,
    findNumber: (key: string) => string | undefined,
): string {
    return replaceTokens(formula, (token) => {
        const key = findFieldKey(token, ownKey);
        const number = key === undefined ? undefined : findNumber(key);
        return number?.startsWith("-") ? `(${number})` : number;
    });
}

// a part without a new text stays
function replaceTokens(formula: string, findText: (token: Token) => string | undefined): string {
    let replaced = "";
    let keptEnd = 0;
    for (const token of readTokens(formula)) {
        const text = findText(token);
        if (text !== undefined) {
            replaced += formula.slice(keptEnd, token.start) + text;
            keptEnd = token.end;
        }
    }
    return replaced + formula.slice(keptEnd);
}

/**
 * Whether a part is an operator, such as `*`.
 *
 * @param token - Part of a formula.
 * @returns Whether it is one. False for a parenthesis and a comma.
 */
export function isOperator({ kind, text }: Token): boolean {
    return kind === "sign" && !["(", ")", ","].includes(text);
}

/**
 * Whether a part ends a value, so that an operator comes next.
 *
 * @param token - Part of a formula. Undefined at the start.
 * @returns Whether it is a field, a number, or a closing parenthesis.
 */
export function isOperandEnd(token: Token | undefined): boolean {
    return token?.kind === "key" || token?.kind === "self" || token?.kind === "number" || token?.text === ")";
}
