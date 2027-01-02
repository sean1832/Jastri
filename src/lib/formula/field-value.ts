/** Value that a formula can have typed in it. */
export type Literal =
    | { readonly kind: "number"; readonly number: number }
    | { readonly kind: "boolean"; readonly isTrue: boolean }
    | { readonly kind: "text"; readonly text: string };

/** What a formula finds in a field. */
export type FieldValue =
    | Literal
    /** Not filled in. */
    | { readonly kind: "blank" }
    /** Object with the fields inside it. */
    | { readonly kind: "object"; readonly findValue: FindFieldValue }
    /** List with its items, in their order. */
    | { readonly kind: "list"; readonly findItems: () => readonly FieldValue[] }
    | UnusableValue;

/** Field that a formula must not use. */
export interface UnusableValue {
    readonly kind: "unusable";
    /** One sentence for the user. */
    readonly message: string;
    /** Whether other values in the file would make it usable. Undefined for no. */
    readonly dependsOnValues?: boolean;
}

/** Gives the value of a field of one object by its key. Undefined for a field that is not there. */
export type FindFieldValue = (key: string) => FieldValue | undefined;

/**
 * Number, text, or boolean of a field.
 *
 * @param value - What a formula finds in the field. Undefined for a field that is not there.
 * @returns Value, undefined for any other kind.
 */
export function readLiteral(value: FieldValue | undefined): Literal | undefined {
    return value?.kind === "number" || value?.kind === "text" || value?.kind === "boolean" ? value : undefined;
}
