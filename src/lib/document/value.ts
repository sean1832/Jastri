/** A string. */
export interface TextValue {
    readonly kind: "text";
    readonly id: number;
    readonly text: string;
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
}

/** A JSON array. */
export interface ListValue {
    readonly kind: "list";
    readonly id: number;
    readonly items: readonly JsonValue[];
}

/** One piece of JSON. */
export type JsonValue = TextValue | NumberValue | BooleanValue | NullValue | GroupValue | ListValue;

/** A key and its value, inside a group. */
export interface Field {
    readonly key: string;
    readonly value: JsonValue;
}

let lastId = 0;

/** Returns an id that no other value has. */
export function buildId(): number {
    lastId += 1;
    return lastId;
}
