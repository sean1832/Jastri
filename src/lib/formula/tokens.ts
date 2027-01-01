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

/** Words that are a key only in quotes. Conditions use them. */
const RESERVED_WORDS: readonly string[] = ["and", "or", "not", "true", "false"];

/** Functions that a formula can use. */
export const FUNCTION_NAMES = ["sqrt", "round"] as const;

/** Name of a function. */
export type FunctionName = (typeof FUNCTION_NAMES)[number];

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

interface FunctionToken extends TokenPlace {
    readonly kind: "function";
    readonly name: FunctionName;
}

interface PlainToken extends TokenPlace {
    readonly kind: "number" | "sign" | "reserved" | "unclosed" | "unknown";
}

/** Smallest part of a formula, such as a number or a sign. */
export type Token = KeyToken | FunctionToken | PlainToken;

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
    const word = text.toLowerCase();
    if (RESERVED_WORDS.includes(word)) {
        return { kind: "reserved", ...place };
    }
    const name = FUNCTION_NAMES.find((known) => known === word);
    if (name !== undefined && after.trimStart().startsWith("(")) {
        return { kind: "function", name, ...place }; // else a field may have that name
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
    if (PLAIN_KEY_PATTERN.test(key) && !RESERVED_WORDS.includes(key.toLowerCase())) {
        return key;
    }
    return `"${key.replaceAll('"', '""')}"`;
}

/**
 * Formula with the keys of its fields changed, all at once. It may hold a mistake, and nothing else of it changes.
 *
 * @param formula - Formula as typed.
 * @param newKeys - New keys, by the old one.
 * @returns New formula, or the same one when it names none of the keys.
 */
export function renameKeys(formula: string, newKeys: ReadonlyMap<string, string>): string {
    let renamed = "";
    let keptEnd = 0;
    for (const token of readTokens(formula)) {
        const newKey = token.kind === "key" ? newKeys.get(token.key) : undefined;
        if (newKey !== undefined) {
            renamed += formula.slice(keptEnd, token.start) + writeKey(newKey);
            keptEnd = token.end;
        }
    }
    return renamed + formula.slice(keptEnd);
}
