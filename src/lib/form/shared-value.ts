import { isPrimitive } from "../document/value";
import type { PrimitiveValue } from "../document/value";
import { buildFirstValue } from "./field-types";
import type { FieldType } from "./field-types";
import type { SelectedValue } from "./selected-value";
import { findSharedSettings } from "./shared-settings";

/** Value of several selected rows, for one box that sets all of them. */
export interface SharedValue {
    /** Value that all of them have, with the id of the first one. An unfilled one when they differ. */
    readonly value: PrimitiveValue;
    /** Whether they differ. */
    readonly isMixed: boolean;
}

/**
 * Value that several rows have in common.
 *
 * @param selectedValues - Values of the rows, at least one.
 * @param type - Field type of all of them. Undefined when they differ.
 * @returns Shared value. Undefined when one box cannot set them: for different types, objects, lists, nulls, IDs, unique
 * values, results of a formula, and choices with different options.
 */
export function findSharedValue(
    selectedValues: readonly SelectedValue[],
    type: FieldType | undefined,
): SharedValue | undefined {
    if (type === undefined || type === "identifier" || type === "null" || !selectedValues.every(takesSharedValue)) {
        return undefined;
    }
    const { mixedNames } = findSharedSettings(selectedValues.map(({ shape }) => shape));
    if (type === "choice" && mixedNames.has("options")) {
        return undefined;
    }
    const values = selectedValues.map(({ value }) => value).filter(isPrimitive);
    const [first] = values;
    const contents = new Set(values.map(readContent));
    if (contents.size === 1) {
        return { value: first, isMixed: false };
    }
    const blank = buildFirstValue(type);
    return isPrimitive(blank) ? { value: { ...blank, id: first.id }, isMixed: true } : undefined;
}

// the same value in a unique field would be a problem, and a formula sets its field by itself
function takesSharedValue({ value, shape, field }: SelectedValue): boolean {
    const isUnique = shape.isUnique === true || field?.isUnique === true;
    return isPrimitive(value) && !isUnique && shape.formula === undefined;
}

// the same for equal values of one field type. Null for a cleared number
function readContent(value: PrimitiveValue): string | boolean | null {
    switch (value.kind) {
        case "text":
        case "number":
            return value.text;
        case "boolean":
            return value.isTrue;
        case "null":
            return null;
        default:
            return value satisfies never;
    }
}
