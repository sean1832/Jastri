import type { IndexStep, LookupCondition, LookupStep } from "../formula/field-path";
import type { Literal } from "../formula/field-value";
import { isIdentifier } from "./identifier-text";
import type { IdentifierStyle } from "./identifier-text";
import type { Item, ListValue } from "./value";

/** Item of a list, to pick from for a formula. */
export interface ListedItem {
    /** What a formula finds the item by. */
    readonly step: IndexStep | LookupStep<Literal>;
    /** Index and values of the item in lowercase, to search in. */
    readonly searchText: string;
}

const LOOKUP_TEXT_LENGTH_MAX = 60; // characters. A longer one is a description
const ID_STYLES: readonly IdentifierStyle[] = [
    { identifierFormat: "uuidV4" },
    { identifierFormat: "uuidV4", isCompact: true },
    { identifierFormat: "ulid" },
]; // any text of 21 characters can be a Nano ID

// a list never changes, and the editor asks again for every letter
const itemsByList = new WeakMap<ListValue, readonly ListedItem[]>();

/**
 * Items of a list with what a formula finds each of them by: its first texts, as many as it takes, when the texts tell
 * all items apart. Else its index. A text that only this item has is not enough, as a status such as "open" may be there
 * once by accident. Numbers change too often.
 *
 * @param list - List to pick from.
 * @returns Items in their order.
 */
export function listItems(list: ListValue): readonly ListedItem[] {
    const known = itemsByList.get(list);
    if (known !== undefined) {
        return known;
    }
    const steps = findTextSteps(list.items);
    const items = list.items.map((item, index): ListedItem => {
        const step = steps?.[index] ?? { kind: "index", index };
        return { step, searchText: `${index} ${writeValues(item)}`.toLowerCase() };
    });
    itemsByList.set(list, items);
    return items;
}

// undefined when the texts do not tell all items apart. Without a step for an item that lacks one of its texts
function findTextSteps(items: readonly Item[]): readonly (LookupStep<Literal> | undefined)[] | undefined {
    const texts = items.map(readTexts);
    const keys = findLookupKeys(texts);
    const steps = new Map<number, LookupStep<Literal> | undefined>();
    const names = items.map(() => ""); // texts of each item so far
    for (let count = 1; count <= keys.length && steps.size < items.length; count++) {
        const key = keys[count - 1];
        const itemCounts = new Map<string, number>();
        for (const [index, itemTexts] of texts.entries()) {
            names[index] += `${JSON.stringify(itemTexts.get(key) ?? null)},`;
            itemCounts.set(names[index], (itemCounts.get(names[index]) ?? 0) + 1);
        }
        for (const [index, itemTexts] of texts.entries()) {
            if (!steps.has(index) && itemCounts.get(names[index]) === 1) {
                steps.set(index, buildLookup(itemTexts, keys.slice(0, count)));
            }
        }
    }
    return steps.size === items.length ? items.map((_, index) => steps.get(index)) : undefined;
}

function buildLookup(texts: ReadonlyMap<string, string>, keys: readonly string[]): LookupStep<Literal> | undefined {
    const conditions = keys.flatMap((key): LookupCondition<Literal>[] => {
        const text = texts.get(key);
        return text === undefined ? [] : [{ key, value: { kind: "text", text } }];
    });
    return conditions.length === keys.length ? { kind: "lookup", conditions } : undefined;
}

// in the order of the items, those of IDs last, as they tell a reader nothing
function findLookupKeys(texts: readonly ReadonlyMap<string, string>[]): readonly string[] {
    const keys = new Set<string>();
    const idKeys = new Set<string>();
    for (const itemTexts of texts) {
        for (const [key, text] of itemTexts) {
            keys.add(key);
            if (ID_STYLES.some((style) => isIdentifier(text, style))) {
                idKeys.add(key);
            }
        }
    }
    return [...[...keys].filter((key) => !idKeys.has(key)), ...idKeys];
}

// those that fit in a formula
function readTexts({ value }: Item): ReadonlyMap<string, string> {
    const texts = new Map<string, string>();
    for (const { key, value: fieldValue } of value.kind === "object" ? value.fields : []) {
        const text = fieldValue.kind === "text" ? fieldValue.text : "";
        const isFitting = text.trim() !== "" && text.length <= LOOKUP_TEXT_LENGTH_MAX && !/[\r\n]/.test(text);
        if (isFitting) {
            texts.set(key, text);
        } else {
            texts.delete(key); // the last one of a repeated key counts
        }
    }
    return texts;
}

function writeValues({ value }: Item): string {
    const values = value.kind === "object" ? value.fields.map((field) => field.value) : [value];
    const texts = values.flatMap((one) => {
        if (one.kind === "text" || one.kind === "number") {
            return [one.text];
        }
        return one.kind === "boolean" ? [String(one.isTrue)] : [];
    });
    return texts.join(" ");
}
