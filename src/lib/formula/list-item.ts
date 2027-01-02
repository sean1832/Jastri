import { namePath, writeLiteral } from "./field-path";
import type { FieldPath, IndexStep, LookupCondition, LookupStep, PathStep } from "./field-path";
import { readLiteral } from "./field-value";
import type { FieldValue, Literal, UnusableValue } from "./field-value";
import { roundOff } from "./rounding-error";

/** Item of a list that a formula names, with the values of the fields that its lookup uses. */
export type ItemStep = IndexStep | LookupStep<Literal>;

/**
 * Step of a formula with the values of the fields that its lookup uses.
 *
 * @param step - Index or lookup.
 * @param findValue - Gives the value of a field beside the list. Undefined for one that no item can have.
 * @returns Step, undefined when a field gives no value.
 */
export function resolveItemStep(
    step: IndexStep | LookupStep,
    findValue: (path: FieldPath) => Literal | undefined,
): ItemStep | undefined {
    if (step.kind === "index") {
        return step;
    }
    const conditions: LookupCondition<Literal>[] = [];
    for (const { key, value } of step.conditions) {
        const literal = value.kind === "field" ? findValue(value.path) : value;
        if (literal === undefined) {
            return undefined;
        }
        conditions.push({ key, value: literal });
    }
    return { kind: "lookup", conditions };
}

/**
 * Items of a list that a step of a formula names.
 *
 * @param items - Items of the list.
 * @param step - Index or lookup.
 * @param findValue - Gives the value of a field of an item. Undefined for one that a lookup cannot compare.
 * @returns Indexes of the items, in their order. At most one for an index.
 */
export function findItemIndexes<Item>(
    items: readonly Item[],
    step: ItemStep,
    findValue: (item: Item, key: string) => Literal | undefined,
): readonly number[] {
    if (step.kind === "index") {
        return step.index >= 0 && step.index < items.length ? [step.index] : [];
    }
    return [...items.keys()].filter((index) => {
        return step.conditions.every(({ key, value }) => isSameLiteral(findValue(items[index], key), value));
    });
}

/**
 * The one item of a list that a step of a formula names.
 *
 * @param listPath - Steps that lead to the list, for messages.
 * @param items - Items of the list.
 * @param step - Index or lookup as in the formula, for messages.
 * @param itemStep - The same with the values of its fields.
 * @returns Item, or why there is not exactly one.
 */
export function findItem(
    listPath: readonly PathStep[],
    items: readonly FieldValue[],
    step: IndexStep | LookupStep,
    itemStep: ItemStep,
): FieldValue {
    const indexes = findItemIndexes(items, itemStep, findItemLiteral);
    if (indexes.length === 1) {
        return items[indexes[0]];
    }
    const name = namePath([...listPath, step]);
    if (indexes.length > 1) {
        const message = `'${name}' must match one item, and not ${indexes.length}, so add another field.`;
        return { kind: "unusable", message, dependsOnValues: true };
    }
    if (itemStep.kind === "index") {
        const range = items.length === 1 ? "be 0" : `be from 0 to ${items.length - 1}`;
        const message =
            items.length === 0
                ? `'${namePath(listPath)}' must have an item for '${name}'.`
                : `The index of '${name}' must ${range}.`;
        return { kind: "unusable", message, dependsOnValues: true };
    }
    return findKeyMistake(listPath, items, itemStep) ?? buildMissMessage(name, items, itemStep);
}

// a key that no item has is a wrong name
function findKeyMistake(
    listPath: readonly PathStep[],
    items: readonly FieldValue[],
    { conditions }: LookupStep<Literal>,
): UnusableValue | undefined {
    if (items.every(({ kind }) => kind === "blank")) {
        return undefined;
    }
    const unknown = conditions.find(({ key }) => {
        return !items.some((item) => item.kind === "object" && item.findValue(key) !== undefined);
    });
    const message = `'${unknown?.key}' must be a field of an item of '${namePath(listPath)}'.`;
    return unknown && { kind: "unusable", message };
}

function buildMissMessage(
    name: string,
    items: readonly FieldValue[],
    { conditions }: LookupStep<Literal>,
): UnusableValue {
    for (const { key, value } of conditions) {
        const kinds = new Set(items.flatMap((item) => findItemLiteral(item, key)?.kind ?? []));
        if (kinds.size > 0 && !kinds.has(value.kind)) {
            const message = `'${key}' must be compared with a ${[...kinds].join(" or a ")} in '${name}'.`;
            return { kind: "unusable", message, dependsOnValues: true };
        }
    }
    const values = conditions.map(({ key, value }) => `the '${key}' ${writeLiteral(value)}`).join(" and ");
    return {
        kind: "unusable",
        message: `'${name}' must match an item, and none has ${values}.`,
        dependsOnValues: true,
    };
}

/**
 * Value of a field of an item that a lookup can compare.
 *
 * @param item - Item of a list.
 * @param key - Key of the field.
 * @returns Value, undefined for any other kind and for a field that is not there.
 */
export function findItemLiteral(item: FieldValue, key: string): Literal | undefined {
    return item.kind === "object" ? readLiteral(item.findValue(key)) : undefined;
}

// as `==` does
function isSameLiteral(value: Literal | undefined, other: Literal): boolean {
    if (value?.kind === "number" && other.kind === "number") {
        return value.number === other.number || roundOff(value.number) === roundOff(other.number);
    }
    if (value?.kind === "text" && other.kind === "text") {
        return value.text === other.text;
    }
    return value?.kind === "boolean" && other.kind === "boolean" && value.isTrue === other.isTrue;
}
