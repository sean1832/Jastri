import { findIndentation } from "./indentation";

/** A string. */
export interface TextValue {
    readonly kind: "text";
    readonly id: number;
    readonly text: string;
    readonly source?: string; // original quoted text, when its escapes are unusual
}

/** A number, held as written so that `1.0` and long ids stay exact. */
export interface NumberValue {
    readonly kind: "number";
    readonly id: number;
    readonly text: string;
}

/** True or false. */
export interface BooleanValue {
    readonly kind: "boolean";
    readonly id: number;
    readonly isTrue: boolean;
}

/** A JSON null. */
export interface NullValue {
    readonly kind: "null";
    readonly id: number;
}

/** A value with nothing inside. */
export type PrimitiveValue = TextValue | NumberValue | BooleanValue | NullValue;

/** A JSON object, with its fields in file order. */
export interface ObjectValue {
    readonly kind: "object";
    readonly id: number;
    readonly fields: readonly Field[];
    readonly spacing?: BracketSpacing;
}

/** A JSON array. */
export interface ListValue {
    readonly kind: "list";
    readonly id: number;
    readonly items: readonly Item[];
    readonly spacing?: BracketSpacing;
}

/** One value inside a list. */
export interface Item {
    readonly value: JsonValue;
    readonly spacing?: EntrySpacing;
}

/** A field of an object or an item of a list. */
export type Entry = Field | Item;

/** The original spaces, line breaks, and comments around a field or item. */
export interface EntrySpacing {
    readonly before: string;
    readonly beforeComma: string;
    readonly afterComma: string; // to the end of the line
}

/** The original spaces, line breaks, and comments inside a pair of brackets. */
export interface BracketSpacing {
    readonly afterOpening: string; // to the end of the line
    readonly beforeClosing: string;
    readonly hasTrailingComma: boolean;
}

/** One piece of JSON. */
export type JsonValue = TextValue | NumberValue | BooleanValue | NullValue | ObjectValue | ListValue;

/** A key and its value, inside an object. */
export interface Field {
    readonly key: string;
    readonly keySource?: string; // original quoted key, when its escapes are unusual
    readonly colon?: string; // original colon, with the text around it
    readonly value: JsonValue;
    readonly spacing?: EntrySpacing;
}

let lastId = 0;

/**
 * Whether a value has nothing inside.
 *
 * @param value - Value to look at.
 * @returns True for a text, a number, a boolean, and a null.
 */
export function isPrimitive(value: JsonValue): value is PrimitiveValue {
    return value.kind !== "object" && value.kind !== "list";
}

/**
 * Id for a new value.
 *
 * @returns Id that no other value has.
 */
export function buildId(): number {
    lastId += 1;
    return lastId;
}

const SPACES = /^[ \t]*$/;
const COLON_AND_SPACES = /^[ \t]*:[ \t]*$/;

/**
 * Copy of a value, ready to add to the same document.
 *
 * @param value - Value to copy.
 * @returns Same data with new ids, without comments or original line breaks.
 */
export function copyValue(value: JsonValue): JsonValue {
    const id = buildId();
    switch (value.kind) {
        case "text":
        case "number":
        case "boolean":
        case "null":
            return { ...value, id };
        case "object": {
            if (!isOneLine(value.fields, value.spacing)) {
                return { kind: "object", id, fields: value.fields.map((field) => copyField(field)) };
            }
            const fields = value.fields.map((field) => copyField(field, field.spacing));
            return { ...value, id, fields };
        }
        case "list": {
            if (!isOneLine(value.items, value.spacing)) {
                return { kind: "list", id, items: value.items.map((item) => ({ value: copyValue(item.value) })) };
            }
            const items = value.items.map((item) => ({ ...item, value: copyValue(item.value) }));
            return { ...value, id, items };
        }
        default:
            return value satisfies never;
    }
}

function copyField(field: Field, spacing?: EntrySpacing): Field {
    const copy = { ...field, value: copyValue(field.value), spacing };
    if (COLON_AND_SPACES.test(field.colon ?? ":")) {
        return copy;
    }
    return { ...copy, colon: undefined }; // comment or line break
}

// line breaks hold the indentation of the old place, so only one-line spacing fits a new place
function isOneLine(entries: readonly Entry[], spacing: BracketSpacing | undefined): boolean {
    const gaps = [spacing?.afterOpening, spacing?.beforeClosing];
    for (const entry of entries) {
        gaps.push(entry.spacing?.before, entry.spacing?.beforeComma, entry.spacing?.afterComma);
    }
    return gaps.every((gap) => SPACES.test(gap ?? ""));
}

/**
 * Object laid out one level deeper, ready to become an item where it stands.
 *
 * @param object - Object to indent.
 * @returns Same data, ids, and comments. The same object when it is on one line.
 */
export function indentObject(object: ObjectValue): JsonValue {
    const unit = findIndentationUnit(object);
    if (unit === undefined) {
        return object;
    }
    return indentLines(object, unit);
}

// how much deeper the fields are than the closing bracket
function findIndentationUnit(object: ObjectValue): string | undefined {
    const outer = findIndentation(object.spacing?.beforeClosing ?? "");
    const firstOnOwnLine = object.fields.find((field) => findIndentation(field.spacing?.before ?? "") !== undefined);
    const inner = findIndentation(firstOnOwnLine?.spacing?.before ?? "");
    if (outer === undefined || !inner?.startsWith(outer)) {
        return undefined;
    }
    return inner.slice(outer.length);
}

function indentLines(value: JsonValue, unit: string): JsonValue {
    switch (value.kind) {
        case "text":
        case "number":
        case "boolean":
        case "null":
            return value;
        case "object": {
            const fields = value.fields.map((field) => ({
                ...field,
                colon: field.colon && indentText(field.colon, unit),
                value: indentLines(field.value, unit),
                spacing: indentEntrySpacing(field.spacing, unit),
            }));
            return { ...value, fields, spacing: indentBracketSpacing(value.spacing, unit) };
        }
        case "list": {
            const items = value.items.map((item) => ({
                value: indentLines(item.value, unit),
                spacing: indentEntrySpacing(item.spacing, unit),
            }));
            return { ...value, items, spacing: indentBracketSpacing(value.spacing, unit) };
        }
        default:
            return value satisfies never;
    }
}

function indentEntrySpacing(spacing: EntrySpacing | undefined, unit: string): EntrySpacing | undefined {
    if (spacing === undefined) {
        return undefined;
    }
    return {
        before: indentText(spacing.before, unit),
        beforeComma: indentText(spacing.beforeComma, unit),
        afterComma: spacing.afterComma,
    };
}

function indentBracketSpacing(spacing: BracketSpacing | undefined, unit: string): BracketSpacing | undefined {
    if (spacing === undefined) {
        return undefined;
    }
    return { ...spacing, beforeClosing: indentText(spacing.beforeClosing, unit) };
}

// after every line break, but not on an empty line
function indentText(text: string, unit: string): string {
    return text.replace(/(?:\r\n|\r|\n)(?![\r\n])/g, (lineBreak) => lineBreak + unit);
}

/**
 * Lookup for entries by the id of their value.
 *
 * @param entries - Fields of one object, or items of one list.
 * @returns Function that gives the entry with an id. It is fast for one at the given index, where an entry mostly is.
 */
export function buildFindEntry(entries: readonly Entry[]): (id: number, index: number) => Entry | undefined {
    let entriesById: ReadonlyMap<number, Entry> | undefined;
    return (id, index) => {
        const entry = entries.at(index);
        if (entry?.value.id === id) {
            return entry;
        }
        entriesById ??= new Map(entries.map((other) => [other.value.id, other])); // a list may hold thousands
        return entriesById.get(id);
    };
}
