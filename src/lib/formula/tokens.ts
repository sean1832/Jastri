import { findFunction } from "./functions";
import type { FormulaFunction, IfFunction } from "./functions";

// A key that is not a plain word is in braces, such as `{unit-price} * quantity`. A `}` inside is written twice. Square
// brackets have no meaning, as they would look like a position or a list. A text is in double or single quotes, and that
// quote inside is written twice.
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
    readonly definition: FormulaFunction | IfFunction;
}

interface TextToken extends TokenPlace {
    readonly kind: "text";
    /** Text without quotes. */
    readonly content: string;
}

interface PlainToken extends TokenPlace {
    /**
     * A sign is an operator, a parenthesis, or a comma. A word is an operator in letters, such as `and`. A dot is
     * between an object and its field.
     */
    readonly kind: "number" | "boolean" | "sign" | "dot" | "word" | "reserved" | "unclosed" | "unknown";
}

/** Smallest part of a formula, such as a number or an operator. */
export type Token = KeyToken | SelfToken | FunctionToken | TextToken | PlainToken;

/** Keys that lead to a field, from the object of the formula inwards. `size.width` is `["size", "width"]`. */
export type FieldPath = readonly string[];

/** Field that a formula names. */
export interface FieldReference {
    /** At least one key. That of the field with the formula for `self`. */
    readonly path: FieldPath;
    /** One key for each step of the path, without the dots. Or `self` alone. */
    readonly steps: readonly (KeyToken | SelfToken)[];
}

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
 * Fields that a formula names. It may hold a mistake.
 *
 * @param tokens - Parts of the formula.
 * @param ownKey - Key of the field with the formula, for `self`.
 * @returns Fields in the order of the formula. One that is there twice is listed twice.
 */
export function findFieldReferences(tokens: readonly Token[], ownKey: string): readonly FieldReference[] {
    const references: FieldReference[] = [];
    for (const [index, token] of tokens.entries()) {
        const isStart = tokens[index - 1]?.kind !== "dot";
        if (isStart && token.kind === "self") {
            references.push({ path: [ownKey], steps: [token] });
        }
        if (isStart && token.kind === "key") {
            const steps = readSteps(tokens, index, token);
            references.push({ path: steps.map(({ key }) => key), steps });
        }
    }
    return references;
}

function readSteps(tokens: readonly Token[], start: number, first: KeyToken): readonly KeyToken[] {
    const steps = [first];
    for (let i = start + 1; tokens[i]?.kind === "dot"; i += 2) {
        const step = tokens.at(i + 1);
        if (step?.kind !== "key") {
            break;
        }
        steps.push(step);
    }
    return steps;
}

/**
 * Whether a formula uses its own field, by the key or as `self`. It may hold a mistake.
 *
 * @param formula - Formula as typed.
 * @param ownKey - Key of the field with the formula.
 * @returns Whether the field is in the formula.
 */
export function usesOwnField(formula: string, ownKey: string): boolean {
    return findFieldReferences(readTokens(formula), ownKey).some(({ path }) => path[0] === ownKey);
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
 * @param findNewKey - Gives the new key of the last step of a path, by the old keys. The steps before it are asked for
 * on their own. Undefined for a key that stays.
 * @returns New formula, or the same one when every key stays.
 */
export function renameKeys(formula: string, findNewKey: (path: FieldPath) => string | undefined): string {
    const replacements: Replacement[] = [];
    for (const { path, steps } of findFieldReferences(readTokens(formula), "")) {
        for (const [index, { kind, start, end }] of steps.entries()) {
            const newKey = kind === "self" ? undefined : findNewKey(path.slice(0, index + 1));
            if (newKey !== undefined) {
                replacements.push({ start, end, text: writeKey(newKey) });
            }
        }
    }
    return replaceParts(formula, replacements);
}

/**
 * Formula with values in the place of its fields, such as `12.5 * 3`.
 *
 * @param formula - Formula as typed.
 * @param ownKey - Key of the field with the formula.
 * @param findText - Gives the value of a field as the formula would have it. Undefined for a name that stays.
 * @returns Text for the user. A negative number is in parentheses.
 */
export function fillInValues(
    formula: string,
    ownKey: string,
    findText: (path: FieldPath) => string | undefined,
): string {
    const replacements: Replacement[] = [];
    for (const { path, steps } of findFieldReferences(readTokens(formula), ownKey)) {
        const text = findText(path);
        if (text !== undefined) {
            const { start } = steps[0];
            const { end } = steps[steps.length - 1];
            replacements.push({ start, end, text: text.startsWith("-") ? `(${text})` : text });
        }
    }
    return replaceParts(formula, replacements);
}

/** New text for a part of a formula. */
interface Replacement {
    readonly start: number;
    readonly end: number;
    readonly text: string;
}

// in the order of the formula
function replaceParts(formula: string, replacements: readonly Replacement[]): string {
    let replaced = "";
    let keptEnd = 0;
    for (const { start, end, text } of replacements) {
        replaced += formula.slice(keptEnd, start) + text;
        keptEnd = end;
    }
    return replaced + formula.slice(keptEnd);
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
 * @returns Whether it is a field, a value, or a closing parenthesis.
 */
export function isOperandEnd(token: Token | undefined): boolean {
    if (token === undefined) {
        return false;
    }
    return ["key", "self", "number", "text", "boolean"].includes(token.kind) || token.text === ")";
}
