/** A string. */
export interface TextValue {
    readonly kind: "text";
    readonly id: number;
    readonly text: string;
    readonly source?: string; // original quoted text, when its escapes are unusual
}

/** A number, held as written so that `1.0` as long ids stay exact. */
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

/** A JSON object, with its fields in file order. */
export interface GroupValue {
    readonly kind: "group";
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

/** A field of a group or an item of a list. */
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
export type JsonValue = TextValue | NumberValue | BooleanValue | NullValue | GroupValue | ListValue;

/** A key and its value, inside a group. */
export interface Field {
    readonly key: string;
    readonly keySource?: string; // original quoted key, when its escapes are unusual
    readonly colon?: string; // original colon, with the text around it
    readonly value: JsonValue;
    readonly spacing?: EntrySpacing;
}
let lastId = 0;

/** Returns an id that no other value has. */
export function buildId(): number {
    lastId += 1;
    return lastId;
}
