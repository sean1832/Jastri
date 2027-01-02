import type { Literal } from "./field-value";
import { readTokens, writeKey, writeText } from "./tokens";
import type { Token } from "./tokens";

/** Item of a list by its index, as in `lines[0]`. */
export interface IndexStep {
    readonly kind: "index";
    /** Integer, counted from 0. One below 0 names no item. */
    readonly index: number;
}

/** Field of the formula's own object that holds the value to find an item by. */
interface ValueField {
    readonly kind: "field";
    readonly path: FieldPath;
}

/** Field of an item, and the value that it must have. */
export interface LookupCondition<Value = Literal | ValueField> {
    readonly key: string;
    readonly value: Value;
}

/** Item of a list by its values, as in `lines[name: "Coffee"]`. */
export interface LookupStep<Value = Literal | ValueField> {
    readonly kind: "lookup";
    /** At least one. The item has the value of each. */
    readonly conditions: readonly LookupCondition<Value>[];
}

/** Key of a field, or one item of a list. */
export type PathStep = string | IndexStep | LookupStep;

/** Steps that lead to a field, from the object of the formula inwards. `size.width` is `["size", "width"]`. */
export type FieldPath = readonly [string, ...PathStep[]];

/** Part of a formula that names a field or an item. */
export interface FieldPlace {
    /** An item is the part in brackets, with them. */
    readonly kind: "key" | "self" | "item";
    /** Offset in the formula. */
    readonly start: number;
    /** Offset after the last character. */
    readonly end: number;
    /** Steps up to this part. Those that come after it in the formula are left out. */
    readonly path: FieldPath;
}

/** Lookup in a formula. */
interface LookupPlace {
    readonly listPath: FieldPath;
    readonly step: LookupStep;
    /** Places of the values, one for each condition. */
    readonly values: readonly Pick<FieldPlace, "start" | "end">[];
}

/** Field that a formula names. */
export interface FieldReference {
    /** That of the field with the formula for `self`. */
    readonly path: FieldPath;
    /** Offset in the formula. */
    readonly start: number;
    /** Offset after the last character. */
    readonly end: number;
    /** Parts that lead to the field. In a lookup, only the key. */
    readonly places: readonly FieldPlace[];
    readonly lookups: readonly LookupPlace[];
    /**
     * Whether it is a key or a value in a lookup. The key is that of every item, so `lines[name: drink]` has the
     * references `lines[name: drink]`, `lines.name`, and `drink`. Two of them are in the lookup.
     */
    readonly isInLookup: boolean;
}

// ============ writing ============

/**
 * Path for a message.
 *
 * @param path - Steps of the path, or only the last ones.
 * @returns Path without the braces that a formula needs, such as `lines[0].unit-price`.
 */
export function namePath(path: readonly PathStep[]): string {
    return joinSteps(path, (key) => key);
}

/**
 * Path as a formula has it.
 *
 * @param path - Steps of the path, or only the last ones.
 * @returns Path with the keys in braces that are no plain words, such as `lines[0].{unit-price}`.
 */
export function writePath(path: readonly PathStep[]): string {
    return joinSteps(path, writeKey);
}

/**
 * Value as a formula has it.
 *
 * @param value - Number, text, or boolean.
 * @returns The value, a text in double quotes.
 */
export function writeLiteral(value: Literal): string {
    switch (value.kind) {
        case "number":
            return String(value.number);
        case "boolean":
            return String(value.isTrue);
        case "text":
            return writeText(value.text);
        default:
            return value satisfies never;
    }
}

function joinSteps(path: readonly PathStep[], nameKey: (key: string) => string): string {
    let text = "";
    for (const [index, step] of path.entries()) {
        if (typeof step !== "string") {
            text += `[${writeItem(step, nameKey)}]`;
            continue;
        }
        text += index === 0 ? nameKey(step) : `.${nameKey(step)}`;
    }
    return text;
}

function writeItem(step: IndexStep | LookupStep, nameKey: (key: string) => string): string {
    if (step.kind === "index") {
        return String(step.index);
    }
    const conditions = step.conditions.map(({ key, value }) => {
        return `${nameKey(key)}: ${value.kind === "field" ? joinSteps(value.path, nameKey) : writeLiteral(value)}`;
    });
    return conditions.join(", ");
}

// ============ reading ============

/** Value in a formula, with the index of the token after it. */
interface LiteralPart {
    readonly value: Literal;
    readonly next: number;
}

/**
 * Number, text, or boolean at a place in a formula.
 *
 * @param tokens - Parts of the formula.
 * @param index - Index of its first token. That of the minus for a negative number.
 * @returns Value, undefined where another part is.
 */
export function readLiteralPart(tokens: readonly Token[], index: number): LiteralPart | undefined {
    const token = tokens.at(index);
    switch (token?.kind) {
        case "text":
            return { value: { kind: "text", text: token.content }, next: index + 1 };
        case "boolean":
            return { value: { kind: "boolean", isTrue: token.text.toLowerCase() === "true" }, next: index + 1 };
        case "number":
            return { value: { kind: "number", number: Number(token.text) }, next: index + 1 };
        default: {
            const number = token?.text === "-" ? tokens.at(index + 1) : undefined;
            return number?.kind === "number"
                ? { value: { kind: "number", number: -Number(number.text) }, next: index + 2 }
                : undefined;
        }
    }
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
    let index = 0;
    while (index < tokens.length) {
        const token = tokens[index];
        const isStart = tokens[index - 1]?.kind !== "dot";
        if (isStart && token.kind === "key") {
            const { inner, next, ...reference } = readReference(tokens, index, token.key, false);
            references.push(reference, ...inner);
            index = next;
            continue;
        }
        if (isStart && token.kind === "self") {
            const { start, end } = token;
            const path: FieldPath = [ownKey];
            const place: FieldPlace = { kind: "self", start, end, path };
            references.push({ path, start, end, places: [place], lookups: [], isInLookup: false });
        }
        index += 1;
    }
    return references;
}

/** What comes after the start of a reference. */
interface ReadPart {
    /** References in its lookups. */
    readonly inner: readonly FieldReference[];
    /** Index of the token after it. */
    readonly next: number;
}

// up to the first step with a mistake
function readReference(
    tokens: readonly Token[],
    index: number,
    firstKey: string,
    isInLookup: boolean,
): FieldReference & ReadPart {
    const { start, end: firstEnd } = tokens[index];
    let path: FieldPath = [firstKey];
    const places: FieldPlace[] = [{ kind: "key", start, end: firstEnd, path }];
    const lookups: LookupPlace[] = [];
    const inner: FieldReference[] = [];
    let next = index + 1;
    for (let sign = tokens.at(next); sign !== undefined; sign = tokens.at(next)) {
        const key = sign.kind === "dot" ? tokens.at(next + 1) : undefined;
        if (key?.kind === "key") {
            path = [...path, key.key];
            places.push({ kind: "key", start: key.start, end: key.end, path });
            next += 2;
            continue;
        }
        if (sign.text !== "[") {
            break;
        }
        const listPath = path;
        const item = readItem(tokens, next, listPath);
        inner.push(...item.inner);
        next = item.next;
        if (item.step === undefined) {
            break;
        }
        path = [...listPath, item.step];
        places.push({ kind: "item", start: sign.start, end: tokens[next - 1].end, path });
        if (item.step.kind === "lookup") {
            lookups.push({ listPath, step: item.step, values: item.values });
        }
    }
    return { path, start, end: places[places.length - 1].end, places, lookups, isInLookup, inner, next };
}

// the part from a `[` to its `]`. Without a step for a mistake
function readItem(
    tokens: readonly Token[],
    openIndex: number,
    listPath: FieldPath,
): ReadPart & { readonly step?: IndexStep | LookupStep; readonly values: LookupPlace["values"] } {
    const inner: FieldReference[] = [];
    const values: Pick<FieldPlace, "start" | "end">[] = [];
    const first = readLiteralPart(tokens, openIndex + 1);
    if (first !== undefined) {
        const { value, next } = first;
        const isIndex = value.kind === "number" && Number.isInteger(value.number) && tokens.at(next)?.text === "]";
        return isIndex
            ? { step: { kind: "index", index: value.number }, next: next + 1, inner, values }
            : { next, inner, values };
    }
    const conditions: LookupCondition[] = [];
    let next = openIndex; // of the `[`, then of each comma
    do {
        const name = tokens.at(next + 1);
        if (name?.kind !== "key" || tokens.at(next + 2)?.kind !== "colon") {
            return { next: next + 1, inner, values };
        }
        const { start, end, key } = name;
        const path: FieldPath = [...listPath, key];
        const place: FieldPlace = { kind: "key", start, end, path };
        inner.push({ path, start, end, places: [place], lookups: [], isInLookup: true });
        const value = readConditionValue(tokens, next + 3);
        if (value === undefined) {
            return { next: next + 3, inner, values };
        }
        inner.push(...value.inner);
        conditions.push({ key, value: value.value });
        values.push({ start: tokens[next + 3].start, end: tokens[value.next - 1].end });
        next = value.next;
    } while (tokens.at(next)?.text === ",");
    return tokens.at(next)?.text === "]"
        ? { step: { kind: "lookup", conditions }, next: next + 1, inner, values }
        : { next, inner, values };
}

function readConditionValue(
    tokens: readonly Token[],
    index: number,
): (ReadPart & Pick<LookupCondition, "value">) | undefined {
    const literal = readLiteralPart(tokens, index);
    if (literal !== undefined) {
        return { ...literal, inner: [] };
    }
    const token = tokens.at(index);
    if (token?.kind !== "key") {
        return undefined;
    }
    const { inner, next, ...reference } = readReference(tokens, index, token.key, true);
    return { value: { kind: "field", path: reference.path }, inner: [reference, ...inner], next };
}

// ============ changes ============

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
 * Formula with the keys of its fields changed, all at once. It may hold a mistake, and nothing else of it changes.
 *
 * @param formula - Formula as typed.
 * @param findNewKey - Gives the new key of the last step of a path, by the old keys. The steps before it are asked for
 * on their own. Undefined for a key that stays.
 * @returns New formula, or the same one when every key stays.
 */
export function renameKeys(formula: string, findNewKey: (path: FieldPath) => string | undefined): string {
    const replacements: Replacement[] = [];
    for (const { places } of findFieldReferences(readTokens(formula), "")) {
        for (const { kind, start, end, path } of places) {
            const newKey = kind === "key" ? findNewKey(path) : undefined;
            if (newKey !== undefined) {
                replacements.push({ start, end, text: writeKey(newKey) });
            }
        }
    }
    return replaceParts(formula, replacements);
}

/**
 * Formula with new texts in its lookups. It may hold a mistake, and nothing else of it changes.
 *
 * @param formula - Formula as typed.
 * @param findNewTexts - Gives the texts that an item has now, by their keys, for the lookup that finds it. Those that it
 * leaves out stay.
 * @returns New formula, or the same one when every text stays.
 */
export function replaceLookupTexts(
    formula: string,
    findNewTexts: (listPath: FieldPath, step: LookupStep) => ReadonlyMap<string, string>,
): string {
    const replacements: Replacement[] = [];
    for (const { lookups } of findFieldReferences(readTokens(formula), "")) {
        for (const { listPath, step, values } of lookups) {
            const newTexts = findNewTexts(listPath, step);
            for (const [index, { key, value }] of step.conditions.entries()) {
                const newText = newTexts.get(key);
                if (value.kind === "text" && newText !== undefined && newText !== value.text) {
                    replacements.push({ ...values[index], text: writeText(newText) });
                }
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
    for (const { path, start, end, isInLookup } of findFieldReferences(readTokens(formula), ownKey)) {
        const text = isInLookup ? undefined : findText(path);
        if (text !== undefined) {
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

// no part is inside another one
function replaceParts(formula: string, replacements: readonly Replacement[]): string {
    let replaced = "";
    let keptEnd = 0;
    for (const { start, end, text } of [...replacements].sort((one, other) => one.start - other.start)) {
        replaced += formula.slice(keptEnd, start) + text;
        keptEnd = end;
    }
    return replaced + formula.slice(keptEnd);
}
