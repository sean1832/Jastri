import type { JastriDocument } from "./document";
import { dropUnusedItemShapes } from "./edits";
import { isSameJson, readJson } from "./json";
import { buildRenamedSchema } from "./renamed-schema";
import { isEmptySchema } from "./schema";
import type { Schema } from "./schema";
import { isPrimitive } from "./value";
import type { BracketSpacing, Entry, EntrySpacing, Field, Item, JsonValue, ListValue, ObjectValue } from "./value";
import { hashValue } from "./value-hash";

/**
 * Document after its text was edited. A value that is still there keeps its id, and one that did not change is the same
 * record. The settings of a renamed field go with it. Those of a field that is gone stay, so that it can be pasted
 * again.
 *
 * @param document - Document before the edit.
 * @param text - Whole text of the file after the edit.
 * @param start - Document from before the first letter of a key was typed, as a key on the way may belong to other
 * fields. Only the text may have changed since then. Defaults to the document before the edit.
 * @returns New document that writes exactly this text, or the same document when nothing changes.
 * @throws JsonError for text that is not JSON.
 */
export function readEditedText(
    document: JastriDocument,
    text: string,
    start: JastriDocument = document,
): JastriDocument {
    const json = readJson(text);
    const root = matchValue(document.root, json.root);
    if (isSameJson({ ...json, root }, document)) {
        return document;
    }
    return dropUnusedItemShapes({ ...json, root, schema: resolveSchema(start, root) });
}

// ============ settings ============

function resolveSchema(start: JastriDocument, root: JsonValue): Schema {
    if (isEmptySchema(start.schema)) {
        return start.schema;
    }
    const newKeys = new Map<number, string>();
    addNewKeys(start.root, root, newKeys);
    return newKeys.size === 0 ? start.schema : buildRenamedSchema(start, newKeys);
}

// a value never keeps its id in another object or list, so only entries of the same one are compared
function addNewKeys(oldValue: JsonValue, newValue: JsonValue, newKeys: Map<number, string>): void {
    if (oldValue === newValue || oldValue.id !== newValue.id || isPrimitive(oldValue) || isPrimitive(newValue)) {
        return;
    }
    const oldEntries = new Map(getEntries(oldValue).map((entry) => [entry.value.id, entry]));
    for (const entry of getEntries(newValue)) {
        const oldEntry = oldEntries.get(entry.value.id);
        if (oldEntry === undefined) {
            continue;
        }
        if ("key" in entry && "key" in oldEntry && entry.key !== oldEntry.key) {
            newKeys.set(entry.value.id, entry.key);
        }
        addNewKeys(oldEntry.value, entry.value, newKeys);
    }
}

function getEntries(value: ObjectValue | ListValue): readonly Entry[] {
    return value.kind === "object" ? value.fields : value.items;
}

// ============ matching ============

// the new value with the ids of the old one, or the old value itself when nothing changed
function matchValue(oldValue: JsonValue, newValue: JsonValue): JsonValue {
    if (oldValue.kind === "object" && newValue.kind === "object") {
        const fields = matchEntries(oldValue.fields, newValue.fields, pairFields(oldValue.fields, newValue.fields));
        const isSame = fields === oldValue.fields && isSameBrackets(oldValue.spacing, newValue.spacing);
        return isSame ? oldValue : { ...newValue, id: oldValue.id, fields };
    }
    if (oldValue.kind === "list" && newValue.kind === "list") {
        const items = matchEntries(oldValue.items, newValue.items, pairItems(oldValue.items, newValue.items));
        const isSame = items === oldValue.items && isSameBrackets(oldValue.spacing, newValue.spacing);
        return isSame ? oldValue : { ...newValue, id: oldValue.id, items };
    }
    if (oldValue.kind !== newValue.kind) {
        return newValue;
    }
    return isSamePrimitive(oldValue, newValue) ? oldValue : { ...newValue, id: oldValue.id };
}

function matchEntries<E extends Entry>(
    oldEntries: readonly E[],
    newEntries: readonly E[],
    pairs: ReadonlyMap<E, E>,
): readonly E[] {
    const matched = newEntries.map((entry): E => {
        const oldEntry = pairs.get(entry);
        if (oldEntry === undefined) {
            return entry;
        }
        const value = matchValue(oldEntry.value, entry.value);
        return value === oldEntry.value && isSameAround(oldEntry, entry) ? oldEntry : { ...entry, value };
    });
    const isSame = matched.length === oldEntries.length && matched.every((entry, index) => entry === oldEntries[index]);
    return isSame ? oldEntries : matched;
}

// old field for each new one: same keys from both ends, then same keys that moved. A field with a new key at the place of
// one that is gone was renamed
function pairFields(oldFields: readonly Field[], newFields: readonly Field[]): ReadonlyMap<Field, Field> {
    const pairs = new Map<Field, Field>();
    const sharedLength = Math.min(oldFields.length, newFields.length);
    let start = 0;
    while (start < sharedLength && oldFields[start].key === newFields[start].key) {
        pairs.set(newFields[start], oldFields[start]);
        start += 1;
    }
    let oldEnd = oldFields.length;
    let newEnd = newFields.length;
    while (oldEnd > start && newEnd > start && oldFields[oldEnd - 1].key === newFields[newEnd - 1].key) {
        oldEnd -= 1;
        newEnd -= 1;
        pairs.set(newFields[newEnd], oldFields[oldEnd]);
    }

    const fieldsByKey = new Map<string, Field[]>();
    for (const field of oldFields.slice(start, oldEnd)) {
        const sameKeyFields = fieldsByKey.get(field.key) ?? [];
        sameKeyFields.push(field);
        fieldsByKey.set(field.key, sameKeyFields);
    }
    for (const field of newFields.slice(start, newEnd)) {
        const oldField = fieldsByKey.get(field.key)?.shift(); // a file may repeat a key
        if (oldField !== undefined) {
            pairs.set(field, oldField);
        }
    }
    if (pairs.size === oldFields.length || pairs.size === newFields.length) {
        return pairs;
    }

    const goneFields = groupByFieldAbove(oldFields, new Set(pairs.values()), (field) => field);
    const addedFields = groupByFieldAbove(newFields, new Set(pairs.keys()), (field) => pairs.get(field));
    for (const [fieldAbove, added] of addedFields) {
        const gone = goneFields.get(fieldAbove) ?? [];
        if (gone.length !== added.length) {
            continue; // no way to tell which one is which
        }
        for (const [index, field] of added.entries()) {
            pairs.set(field, gone[index]);
        }
    }
    return pairs;
}

// fields without a pair, by the old field of the last pair above them. Undefined for those above every pair
function groupByFieldAbove(
    fields: readonly Field[],
    pairedFields: ReadonlySet<Field>,
    findOldField: (field: Field) => Field | undefined,
): ReadonlyMap<Field | undefined, readonly Field[]> {
    const groups = new Map<Field | undefined, Field[]>();
    let fieldAbove: Field | undefined;
    for (const field of fields) {
        if (pairedFields.has(field)) {
            fieldAbove = findOldField(field);
            continue;
        }
        const group = groups.get(fieldAbove) ?? [];
        group.push(field);
        groups.set(fieldAbove, group);
    }
    return groups;
}

// old item for each new one: equal ones from both ends, then equal ones that moved, then the rest in order
function pairItems(oldItems: readonly Item[], newItems: readonly Item[]): ReadonlyMap<Item, Item> {
    const pairs = new Map<Item, Item>();
    const sharedLength = Math.min(oldItems.length, newItems.length);
    let start = 0;
    while (start < sharedLength && isSameData(oldItems[start].value, newItems[start].value)) {
        pairs.set(newItems[start], oldItems[start]);
        start += 1;
    }
    let oldEnd = oldItems.length;
    let newEnd = newItems.length;
    while (oldEnd > start && newEnd > start && isSameData(oldItems[oldEnd - 1].value, newItems[newEnd - 1].value)) {
        oldEnd -= 1;
        newEnd -= 1;
        pairs.set(newItems[newEnd], oldItems[oldEnd]);
    }

    const oldRest = new Set(oldItems.slice(start, oldEnd));
    const newRest = new Set(newItems.slice(start, newEnd));
    if (oldRest.size > 1 || newRest.size > 1) {
        pairMovedItems(oldRest, newRest, pairs);
    }
    const oldLeft = [...oldRest];
    for (const [index, item] of [...newRest].entries()) {
        if (index < oldLeft.length) {
            pairs.set(item, oldLeft[index]);
        }
    }
    return pairs;
}

// takes the items that it pairs out of both sets
function pairMovedItems(oldRest: Set<Item>, newRest: Set<Item>, pairs: Map<Item, Item>): void {
    const itemsByHash = new Map<string, Item[]>();
    for (const item of oldRest) {
        const hash = hashValue(item.value);
        const sameHashItems = itemsByHash.get(hash) ?? [];
        sameHashItems.push(item);
        itemsByHash.set(hash, sameHashItems);
    }
    for (const item of newRest) {
        const oldItem = itemsByHash.get(hashValue(item.value))?.shift();
        if (oldItem !== undefined) {
            pairs.set(item, oldItem);
            oldRest.delete(oldItem);
            newRest.delete(item);
        }
    }
}

// ============ comparing ============

// whatever the spaces and comments
function isSameData(value: JsonValue, other: JsonValue): boolean {
    if (value.kind === "object" && other.kind === "object") {
        const { fields } = other;
        return (
            value.fields.length === fields.length &&
            value.fields.every(
                (field, index) => field.key === fields[index].key && isSameData(field.value, fields[index].value),
            )
        );
    }
    if (value.kind === "list" && other.kind === "list") {
        const { items } = other;
        return (
            value.items.length === items.length &&
            value.items.every((item, index) => isSameData(item.value, items[index].value))
        );
    }
    return isSamePrimitive(value, other);
}

function isSamePrimitive(value: JsonValue, other: JsonValue): boolean {
    if (value.kind === "text" && other.kind === "text") {
        return value.text === other.text && value.source === other.source;
    }
    if (value.kind === "number" && other.kind === "number") {
        return value.text === other.text;
    }
    if (value.kind === "boolean" && other.kind === "boolean") {
        return value.isTrue === other.isTrue;
    }
    return value.kind === "null" && other.kind === "null";
}

// key, spaces, and comments
function isSameAround(entry: Entry, other: Entry): boolean {
    if ("key" in entry && "key" in other) {
        const isSameKey = entry.key === other.key && entry.keySource === other.keySource && entry.colon === other.colon;
        return isSameKey && isSameSpacing(entry.spacing, other.spacing);
    }
    return isSameSpacing(entry.spacing, other.spacing);
}

function isSameSpacing(spacing: EntrySpacing | undefined, other: EntrySpacing | undefined): boolean {
    return (
        spacing?.before === other?.before &&
        spacing?.beforeComma === other?.beforeComma &&
        spacing?.afterComma === other?.afterComma
    );
}

function isSameBrackets(spacing: BracketSpacing | undefined, other: BracketSpacing | undefined): boolean {
    return (
        spacing?.afterOpening === other?.afterOpening &&
        spacing?.beforeClosing === other?.beforeClosing &&
        spacing?.hasTrailingComma === other?.hasTrailingComma
    );
}
