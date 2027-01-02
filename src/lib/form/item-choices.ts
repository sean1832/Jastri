import { findItemLiteral } from "../document/formula-path";
import { listItems } from "../document/listed-items";
import { findFormulaField, readFieldLiteral } from "../document/results";
import type { FormulaDetails, FormulaField, FormulaItems } from "../document/results";
import { findMatches } from "../formula/completion";
import { findFieldReferences, namePath, writeLiteral, writePath } from "../formula/field-path";
import type { Literal } from "../formula/field-value";
import type { ItemCompletion } from "../formula/item-completion";
import { findItemIndexes, resolveItemStep } from "../formula/list-item";
import { readTokens } from "../formula/tokens";
import { writeFieldValue, writeItemValues } from "./field-value-text";
import type { Choice, Offer } from "./formula-choices";

/** Brackets in a formula that name no single item. */
export interface LostItem {
    /** Path of the list, for the user. */
    readonly listName: string;
    /** Offset after the opening bracket. */
    readonly start: number;
    /** Offset of the closing bracket. */
    readonly end: number;
}

const SHOWN_ITEMS_MAX = 100; // the user types to find the others
const LOOKUP_KINDS: readonly FormulaField["kind"][] = ["text", "number", "boolean"];

/**
 * What can come between the brackets of an item: the items of the list, the fields to find one by, or the values of
 * such a field.
 *
 * @param completion - Part to complete.
 * @param fields - Fields that the formula can name.
 * @returns Choices. Null where none is left, and for a list that is not there.
 */
export function buildItemOffer(completion: ItemCompletion, fields: readonly FormulaField[]): Offer | null {
    const list = findFormulaField(fields, completion.listPath);
    if (list?.items === undefined) {
        return null;
    }
    const { start, end, query, key, isFirst, conditions } = completion;
    if (key !== undefined) {
        const choices = buildValueChoices(completion, list, key, fields);
        const isDone = choices.some(({ name, kind, item, follower }) => {
            const isWhole = name === query && (kind !== "option" || completion.isText);
            return isWhole && item === undefined && follower === undefined; // a comma comes next
        });
        return choices.length === 0 || isDone ? null : { start, end, query, choices };
    }
    const index = /^\d+$/.test(query) ? Number(query) : -1;
    if (isFirst && index >= 0 && index < list.items.list.items.length) {
        return null; // else Enter would pick another item that has this number in it
    }
    const usedKeys = conditions.map((condition) => condition.key);
    const keys = (list.findFields?.() ?? []).filter((field) => {
        return LOOKUP_KINDS.includes(field.kind) && !usedKeys.includes(field.key);
    });
    const keyChoices = keys.map((field): Choice => {
        return { name: field.key, detail: "find by this field", kind: "field", icon: field.kind, follower: ":" };
    });
    const items = isFirst ? buildItemChoices(completion, list.items) : [];
    const choices = [...items, ...findMatches(keyChoices, query)];
    return choices.length === 0 ? null : { start, end, query, choices };
}

/**
 * Items that a formula names but does not find, or not only one.
 *
 * @param text - Formula as typed. It may hold a mistake.
 * @param details - Fields that the formula can name.
 * @returns Places in the order of the formula.
 */
export function findLostItems(text: string, { key, fields }: FormulaDetails): readonly LostItem[] {
    const places = findFieldReferences(readTokens(text), key).flatMap((reference) => reference.places);
    return places.flatMap(({ kind, start, end, path: [firstKey, ...steps] }) => {
        const listPath = [firstKey, ...steps.slice(0, -1)] as const;
        const isLost =
            kind === "item" &&
            findFormulaField(fields, listPath)?.items !== undefined &&
            findFormulaField(fields, [firstKey, ...steps]) === undefined;
        return isLost ? [{ listName: namePath(listPath), start: start + 1, end: end - 1 }] : [];
    });
}

function buildItemChoices({ query, itemEnd }: ItemCompletion, { list, describe }: FormulaItems): readonly Choice[] {
    const words = query.toLowerCase().split(/\s+/);
    const choices: Choice[] = [];
    for (const [index, { step, searchText }] of listItems(list).entries()) {
        if (!words.every((word) => searchText.includes(word))) {
            continue;
        }
        const item = describe(index);
        const shownKeys = step.kind === "lookup" ? step.conditions.map(({ key }) => key) : [];
        choices.push({
            name: writePath([step]).slice(1, -1), // without the brackets
            detail: writeItemValues(item, shownKeys),
            kind: "item",
            icon: item.kind,
            item: { end: itemEnd, hasFields: item.kind === "object" },
        });
        if (choices.length === SHOWN_ITEMS_MAX) {
            break;
        }
    }
    return choices;
}

// values that the items have there, then the fields beside the list that can hold one
function buildValueChoices(
    { query, end, itemEnd, conditions, isText }: ItemCompletion,
    { items, findFields }: FormulaField,
    key: string,
    fields: readonly FormulaField[],
): readonly Choice[] {
    const list = items?.list.items ?? [];
    const step = resolveItemStep({ kind: "lookup", conditions }, (path) => {
        return readFieldLiteral(findFormulaField(fields, path));
    });
    const indexes = step === undefined ? [...list.keys()] : findItemIndexes(list, step, findItemLiteral);
    const values = new Map<string, { readonly literal: Literal; count: number }>();
    for (const index of indexes) {
        const literal = findItemLiteral(list[index], key);
        if (literal !== undefined) {
            const text = writeLiteral(literal);
            const value = values.get(text) ?? { literal, count: 0 };
            value.count += 1;
            values.set(text, value);
        }
    }
    const isLast = end === itemEnd;
    const hasFields = list.some(({ value }) => value.kind === "object");
    const valueChoices = [...values].map(([text, { literal, count }]): Choice => {
        return {
            name: literal.kind === "text" ? literal.text : text,
            detail: count === 1 ? "" : `${count} items`,
            kind: literal.kind === "text" ? "option" : "value",
            icon: literal.kind,
            item: count === 1 && isLast ? { end, hasFields } : undefined,
        };
    });
    const shownValues = findMatches(valueChoices, query).slice(0, SHOWN_ITEMS_MAX);
    if (isText) {
        return shownValues; // no field is in quotes
    }
    const keyKind = findFields?.().find((field) => field.key === key)?.kind;
    const usableFields = fields.filter(
        ({ kind, isCircular }) => !isCircular && (kind === keyKind || kind === "object"),
    );
    const fieldChoices = usableFields.map((field): Choice => {
        const isObject = field.kind === "object";
        return {
            name: field.key,
            detail: writeFieldValue(field),
            kind: "field",
            icon: field.kind,
            follower: isObject ? "." : undefined,
            item: isObject || !isLast ? undefined : { end, hasFields },
        };
    });
    return [...shownValues, ...findMatches(fieldChoices, query)];
}
