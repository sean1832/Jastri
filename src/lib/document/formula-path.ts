import type { FieldPath, IndexStep, LookupStep } from "../formula/field-path";
import type { Literal } from "../formula/field-value";
import { findItemIndexes, resolveItemStep } from "../formula/list-item";
import type { Item, JsonValue, ListValue, ObjectValue } from "./value";

/** Gives the value of a field of one object by its key. Undefined for a field that is not there. */
export type FindJsonValue = (key: string) => JsonValue | undefined;

/**
 * Value of a field, the last one of a repeated key, as most programs read it.
 *
 * @param object - Object that holds the field.
 * @param key - Key of the field.
 * @returns Value, undefined for a field that is not there.
 */
export function findLastValue({ fields }: ObjectValue, key: string): JsonValue | undefined {
    return fields.findLast((field) => field.key === key)?.value;
}

/**
 * Values on the way of a formula path, each inside the one before.
 *
 * @param findValue - Gives the fields of the object that the path starts at.
 * @param path - Steps of the path.
 * @returns One value for each step. Fewer when a step leads nowhere, and after a list that the path takes no item of.
 */
export function findPathValues(findValue: FindJsonValue, path: FieldPath): readonly JsonValue[] {
    const values: JsonValue[] = [];
    for (const [index, step] of path.entries()) {
        const holder = values.at(-1);
        let value: JsonValue | undefined;
        if (index === 0 && typeof step === "string") {
            value = findValue(step);
        } else if (holder?.kind === "object" && typeof step === "string") {
            value = findLastValue(holder, step);
        } else if (holder?.kind === "list" && typeof step !== "string") {
            value = findStepItem(holder, step, findValue)?.value;
        }
        if (value === undefined) {
            break;
        }
        values.push(value);
    }
    return values;
}

/**
 * The one item of a list that a step of a formula names.
 *
 * @param list - List.
 * @param step - Index or lookup.
 * @param findValue - Gives the fields of the object that the formula is for, which a lookup may use.
 * @returns Item, undefined when there is not exactly one.
 */
export function findStepItem(
    list: ListValue,
    step: IndexStep | LookupStep,
    findValue: FindJsonValue,
): Item | undefined {
    const itemStep = resolveItemStep(step, (path) => {
        const values = findPathValues(findValue, path);
        return values.length === path.length ? readJsonLiteral(values.at(-1)) : undefined;
    });
    const [index, ...others] = itemStep === undefined ? [] : findItemIndexes(list.items, itemStep, findItemLiteral);
    return index === undefined || others.length > 0 ? undefined : list.items[index];
}

/**
 * Value of a field of an item that a lookup can compare.
 *
 * @param item - Item of a list.
 * @param key - Key of the field.
 * @returns Value, undefined for any other kind and for a field that is not there.
 */
export function findItemLiteral({ value }: Item, key: string): Literal | undefined {
    return value.kind === "object" ? readJsonLiteral(findLastValue(value, key)) : undefined;
}

function readJsonLiteral(value: JsonValue | undefined): Literal | undefined {
    switch (value?.kind) {
        case "number":
            return { kind: "number", number: Number(value.text) };
        case "text":
            return { kind: "text", text: value.text };
        case "boolean":
            return { kind: "boolean", isTrue: value.isTrue };
        default:
            return undefined;
    }
}
