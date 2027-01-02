import { findFunction } from "./functions";
import type { FormulaFunction } from "./functions";

// A key that is not a plain word is in braces, such as `{unit-price} * quantity`. A `}` inside is written twice. A text is
// in double or single quotes, and that quote inside is written twice. Square brackets are around an item of a list.
const KEY_SOURCE = String.raw`\{(?:[^}\r\n]|\}\})*\}|[\p{L}_][\p{L}\p{N}_]*`;
const PLAIN_KEY_PATTERN = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const TOKEN_PATTERN = new RegExp(
    [
        String.raw`\s+`,
        `(?<key>${KEY_SOURCE})`,
        String.raw`(?<number>\d+(?:\.\d+)?)`,
        String.raw`(?<text>"(?:[^"\r\n]|"")*"|'(?:[^'\r\n]|'')*')`,
        String.raw`(?<sign>[<>=!]=|<(?!>)|[-+*/^(),>])`,
        String.raw`(?<dot>\.)`,
        String.raw`(?<bracket>[[\]])`,
        String.raw`(?<colon>:)`,
        String.raw`(?<unclosed>[{"'][^\r\n]*)`,
        String.raw`(?<unknown><>|&&|\|\||.)`,
    ].join("|"),
    "gu",
);

/** Word for the field that the formula or the calculation is for. A field of that name is in braces. */
export const SELF_WORD = "self";
const OPERATOR_WORDS: readonly string[] = ["and", "or", "not"];
const BOOLEAN_WORDS: readonly string[] = ["true", "false"];
const RESERVED_WORDS: readonly string[] = ["null", "parent", "root"]; // kept for later
/** Words that are a key only in braces, in lowercase. */
const BRACED_KEYS: readonly string[] = [SELF_WORD, ...OPERATOR_WORDS, ...BOOLEAN_WORDS, ...RESERVED_WORDS];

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
    /** Key without braces. */
    readonly key: string;
}

interface SelfToken extends TokenPlace {
    readonly kind: "self";
}

interface FunctionToken extends TokenPlace {
    readonly kind: "function";
    readonly definition: FormulaFunction;
}

interface TextToken extends TokenPlace {
    readonly kind: "text";
    /** Text without quotes. */
    readonly content: string;
}

interface PlainToken extends TokenPlace {
    /**
     * A sign is an operator, a parenthesis, or a comma. A word is an operator in letters, such as `and`. A dot is
     * between an object and its field. Square brackets are around an item of a list, and a colon is between a field of
     * that item and its value.
     */
    readonly kind:
        "number" | "boolean" | "sign" | "dot" | "bracket" | "colon" | "word" | "reserved" | "unclosed" | "unknown";
}

/** Smallest part of a formula, such as a number or an operator. */
export type Token = KeyToken | SelfToken | FunctionToken | TextToken | PlainToken;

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
        } else if (groups.text !== undefined) {
            tokens.push({ kind: "text", content: readText(text), ...place });
        } else if (groups.sign !== undefined) {
            tokens.push({ kind: "sign", ...place });
        } else if (groups.dot !== undefined) {
            tokens.push({ kind: "dot", ...place });
        } else if (groups.bracket !== undefined) {
            tokens.push({ kind: "bracket", ...place });
        } else if (groups.colon !== undefined) {
            tokens.push({ kind: "colon", ...place });
        } else if (groups.unclosed !== undefined) {
            tokens.push({ kind: "unclosed", ...place });
        } else if (groups.unknown !== undefined) {
            tokens.push({ kind: "unknown", ...place });
        }
    }
    return tokens;
}

function readText(source: string): string {
    const [quote] = source;
    return source.slice(1, -1).replaceAll(quote + quote, quote);
}

function readWord(place: TokenPlace, after: string): Token {
    const { text } = place;
    if (text.startsWith("{")) {
        return { kind: "key", key: text.slice(1, -1).replaceAll("}}", "}"), ...place };
    }
    const word = text.toLowerCase();
    if (word === SELF_WORD) {
        return { kind: "self", ...place };
    }
    if (OPERATOR_WORDS.includes(word)) {
        return { kind: "word", ...place };
    }
    if (BOOLEAN_WORDS.includes(word)) {
        return { kind: "boolean", ...place };
    }
    if (RESERVED_WORDS.includes(word)) {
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
 * @returns The key, in braces unless it is a plain word.
 */
export function writeKey(key: string): string {
    if (PLAIN_KEY_PATTERN.test(key) && !BRACED_KEYS.includes(key.toLowerCase())) {
        return key;
    }
    return `{${key.replaceAll("}", "}}")}}`;
}

/**
 * Text as a formula has it.
 *
 * @param content - Text without quotes.
 * @returns The text in double quotes.
 */
export function writeText(content: string): string {
    return `"${content.replaceAll('"', '""')}"`;
}

/**
 * Whether a part is an operator, such as `*` or `and`.
 *
 * @param token - Part of a formula.
 * @returns Whether it is one. False for a parenthesis and a comma.
 */
export function isOperator({ kind, text }: Token): boolean {
    return kind === "word" || (kind === "sign" && !["(", ")", ","].includes(text));
}

/**
 * Whether a part ends a value, so that an operator comes next.
 *
 * @param token - Part of a formula. Undefined at the start.
 * @returns Whether it is a field, a value, or a closing parenthesis or bracket.
 */
export function isOperandEnd(token: Token | undefined): boolean {
    if (token === undefined) {
        return false;
    }
    return ["key", "self", "number", "text", "boolean"].includes(token.kind) || [")", "]"].includes(token.text);
}
