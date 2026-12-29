import type { JastriDocument } from "./document";
import { buildTemplateKey } from "./schema";
import { EMPTY_SHAPE, findShape, replaceShape } from "./shape";
import type { Settings, Shape } from "./shape";
import { copyBlank } from "./template";
import type { Entry, GroupValue, JsonValue, ListValue } from "./value";

// Every edit takes a document and returns a new one, which shares all unchanged parts.
// An edit with nothing to change returns the document it was given.

/** One change to a document. Takes the document and returns the new one. */
export type Edit = (document: JastriDocument) => JastriDocument;

type ChangeEntries = <E extends Entry>(entries: readonly E[]) => readonly E[];

/**
 * Document with one value replaced, such as by typing. The id, key, place, and settings stay.
 *
 * @param document - Document to edit.
 * @param id - Id of the value to replace.
 * @param newValue - Value to put in its place. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no value has the id.
 */
export function replaceValue(document: JastriDocument, id: number, newValue: JsonValue): JastriDocument {
    const root = changeValue(document.root, id, () => ({ ...newValue, id }));
    return replaceRoot(document, root);
}

/**
 * Document with one value replaced by one of another type. The id, key, and place stay, the settings go.
 *
 * @param document - Document to edit.
 * @param id - Id of the value to replace.
 * @param newValue - Value to put in its place. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no value has the id.
 */
export function retypeValue(document: JastriDocument, id: number, newValue: JsonValue): JastriDocument {
    const keys = findKeys(document.root, id);
    return placeShape(replaceValue(document, id, newValue), keys, EMPTY_SHAPE);
}

/**
 * Document with some settings of one value changed. The value stays.
 *
 * @param document - Document to edit.
 * @param id - Id of the value.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when nothing changes or the value is inside a list.
 */
export function changeSettings(document: JastriDocument, id: number, settings: Settings): JastriDocument {
    const keys = findKeys(document.root, id);
    if (keys === undefined) {
        return document;
    }
    const shape = findShape(document.schema.rootShape, keys) ?? EMPTY_SHAPE;
    const names = Object.keys(settings) as (keyof Settings)[]; // Object.keys gives plain strings
    if (names.every((name) => shape[name] === settings[name])) {
        return document;
    }
    return placeShape(document, keys, { ...shape, ...settings });
}

/**
 * Document with the settings of one value copied to another, such as a duplicate.
 *
 * @param document - Document to edit.
 * @param sourceId - Id of the value to copy from.
 * @param targetId - Id of the value to copy to.
 * @returns New document, or the same document when there are no settings to copy or a value is inside a list.
 */
export function copyShape(document: JastriDocument, sourceId: number, targetId: number): JastriDocument {
    const sourceKeys = findKeys(document.root, sourceId);
    const shape = sourceKeys === undefined ? undefined : findShape(document.schema.rootShape, sourceKeys);
    if (shape === undefined) {
        return document;
    }
    return placeShape(document, findKeys(document.root, targetId), shape);
}

/**
 * Document with a new template made from one item, which the list of the item then follows. No value changes.
 *
 * @param document - Document to edit.
 * @param itemId - Id of the value of the item.
 * @param name - Name of the template.
 * @returns New document, or the same document when the value is not a group or list in a list that can have settings.
 */
export function makeItemTemplate(document: JastriDocument, itemId: number, name: string): JastriDocument {
    const list = findParent(document.root, itemId);
    if (list?.kind !== "list" || findKeys(document.root, list.id) === undefined) {
        return document;
    }
    const item = list.items.find(({ value }) => value.id === itemId)?.value;
    if (item?.kind !== "group" && item?.kind !== "list") {
        return document;
    }
    const key = buildTemplateKey(document.schema, name);
    const template = { key, name, value: copyBlank(item), shape: EMPTY_SHAPE };
    const templates = [...document.schema.templates, template];
    const withTemplate = { ...document, schema: { ...document.schema, templates } };
    return changeSettings(withTemplate, list.id, { itemTemplateKey: key });
}

/**
 * Document with a field added to a group.
 *
 * @param document - Document to edit.
 * @param groupId - Id of the group.
 * @param index - Place of the new field, in [0, number of fields].
 * @param key - Key of the new field.
 * @param value - Value of the new field. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no group has the id.
 */
export function addField(
    document: JastriDocument,
    groupId: number,
    index: number,
    key: string,
    value: JsonValue,
): JastriDocument {
    const root = changeValue(document.root, groupId, (group) => {
        if (group.kind !== "group") {
            return group;
        }
        const fields = insertAt(group.fields, index, { key, value });
        return { ...group, fields: respace(group.fields, fields) };
    });
    return replaceRoot(document, root);
}

/**
 * Document with an item added to a list.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param index - Place of the new item, in [0, number of items].
 * @param value - Value of the new item. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no list has the id.
 */
export function addItem(document: JastriDocument, listId: number, index: number, value: JsonValue): JastriDocument {
    const root = changeValue(document.root, listId, (list) => {
        if (list.kind !== "list") {
            return list;
        }
        const items = insertAt(list.items, index, { value });
        return { ...list, items: respace(list.items, items) };
    });
    return replaceRoot(document, root);
}

/**
 * Document with one field renamed. Its settings go with it. A key that another field already has is not refused.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param key - New key.
 * @param keySource - Original quoted key, to go back to the exact text of the file.
 * @returns New document, or the same document when no field holds the value.
 */
export function renameField(
    document: JastriDocument,
    valueId: number,
    key: string,
    keySource?: string,
): JastriDocument {
    const group = findParent(document.root, valueId);
    if (group?.kind !== "group") {
        return document;
    }
    const fields = group.fields.map((field) => {
        if (field.value.id !== valueId) {
            return field;
        }
        return { ...field, key, keySource };
    });
    const root = changeValue(document.root, group.id, () => ({ ...group, fields }));
    const renamed = replaceRoot(document, root);

    const oldKeys = findKeys(document.root, valueId);
    if (oldKeys === undefined) {
        return renamed;
    }
    const shape = findShape(document.schema.rootShape, oldKeys) ?? EMPTY_SHAPE;
    return placeShape(dropUnusedShape(renamed, oldKeys), findKeys(root, valueId), shape);
}

/**
 * Document without one field or item. Its comments and settings go with it.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field or item.
 * @returns New document, or the same document when no field or item holds the value.
 */
export function removeEntry(document: JastriDocument, valueId: number): JastriDocument {
    const removed = changeSiblings(document, valueId, (entries) =>
        entries.filter((entry) => entry.value.id !== valueId),
    );
    return dropUnusedShape(removed, findKeys(document.root, valueId));
}

/**
 * Document with one field or item moved inside its group or list. Its comments go with it.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field or item.
 * @param index - Final place, in [0, number of entries - 1].
 * @returns New document, or the same document when the place does not change or no field or item holds the value.
 */
export function moveEntry(document: JastriDocument, valueId: number, index: number): JastriDocument {
    return changeSiblings(document, valueId, (entries) => {
        const entry = entries.find((sibling) => sibling.value.id === valueId);
        if (entry === undefined || entries.indexOf(entry) === index) {
            return entries;
        }
        const others = entries.filter((sibling) => sibling !== entry);
        return insertAt(others, index, entry);
    });
}

/**
 * Group or list that directly holds a value.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value.
 * @returns Group or list, undefined for the root and for an unknown id.
 */
export function findParent(root: JsonValue, valueId: number): GroupValue | ListValue | undefined {
    if (root.kind !== "group" && root.kind !== "list") {
        return undefined;
    }
    for (const entry of getEntries(root)) {
        if (entry.value.id === valueId) {
            return root;
        }
        const parent = findParent(entry.value, valueId);
        if (parent !== undefined) {
            return parent;
        }
    }
    return undefined;
}

function getEntries(container: GroupValue | ListValue): readonly Entry[] {
    if (container.kind === "group") {
        return container.fields;
    }
    return container.items;
}

function replaceRoot(document: JastriDocument, root: JsonValue): JastriDocument {
    if (root === document.root) {
        return document;
    }
    return { ...document, root };
}

// replaces one value and every group and list above it
function changeValue(value: JsonValue, id: number, change: (value: JsonValue) => JsonValue): JsonValue {
    if (value.id === id) {
        return change(value);
    }
    if (value.kind !== "group" && value.kind !== "list") {
        return value;
    }
    return changeEntries(value, (entries) => {
        for (const [index, entry] of entries.entries()) {
            const changed = changeValue(entry.value, id, change);
            if (changed !== entry.value) {
                const copy = [...entries];
                copy[index] = { ...entry, value: changed };
                return copy;
            }
        }
        return entries;
    });
}

// changes the group or list that holds a value
function changeSiblings(document: JastriDocument, valueId: number, change: ChangeEntries): JastriDocument {
    const parent = findParent(document.root, valueId);
    if (parent === undefined) {
        return document;
    }
    const changed = changeEntries(parent, (entries) => respace(entries, change(entries)));
    return replaceRoot(
        document,
        changeValue(document.root, parent.id, () => closeUp(changed)),
    );
}

// the same group or list when the entries did not change
function changeEntries(container: GroupValue | ListValue, change: ChangeEntries): GroupValue | ListValue {
    if (container.kind === "group") {
        const fields = change(container.fields);
        if (fields === container.fields) {
            return container;
        }
        return { ...container, fields };
    }
    const items = change(container.items);
    if (items === container.items) {
        return container;
    }
    return { ...container, items };
}

function insertAt<E>(entries: readonly E[], index: number, entry: E): readonly E[] {
    return [...entries.slice(0, index), entry, ...entries.slice(index)];
}

// ==========================
// shapes
// ==========================

// keys from the root to a value, undefined for an unknown id and inside a list, where nothing has a shape
function findKeys(value: JsonValue, id: number): readonly string[] | undefined {
    if (value.id === id) {
        return [];
    }
    if (value.kind !== "group") {
        return undefined;
    }
    for (const field of value.fields) {
        const innerKeys = findKeys(field.value, id);
        if (innerKeys !== undefined) {
            return [field.key, ...innerKeys];
        }
    }
    return undefined;
}

function placeShape(document: JastriDocument, keys: readonly string[] | undefined, shape: Shape): JastriDocument {
    if (keys === undefined || (findShape(document.schema.rootShape, keys) ?? EMPTY_SHAPE) === shape) {
        return document;
    }
    const rootShape = replaceShape(document.schema.rootShape, keys, shape);
    return { ...document, schema: { ...document.schema, rootShape } };
}

// a file may repeat a key, the shape then stays for the other field
function dropUnusedShape(document: JastriDocument, keys: readonly string[] | undefined): JastriDocument {
    if (keys === undefined || hasField(document.root, keys)) {
        return document;
    }
    return placeShape(document, keys, EMPTY_SHAPE);
}

function hasField(value: JsonValue, keys: readonly string[]): boolean {
    if (keys.length === 0) {
        return true;
    }
    if (value.kind !== "group") {
        return false;
    }
    const [key, ...innerKeys] = keys;
    return value.fields.some((field) => field.key === key && hasField(field.value, innerKeys));
}

// ==========================
// spacing
// ==========================

// [1, 2] has no space before 1 and one before 2, so a new first entry trades spaces with the old one
function respace<E extends Entry>(oldEntries: readonly E[], newEntries: readonly E[]): readonly E[] {
    const oldFirst = oldEntries[0];
    const newFirst = newEntries[0];
    if (oldFirst === undefined || newFirst === undefined || oldFirst === newFirst) {
        return newEntries;
    }
    const firstSpaces = findSpaces(oldFirst);
    const hasComment = newFirst.spacing !== undefined && findSpaces(newFirst) === undefined;
    if (firstSpaces === undefined || hasComment) {
        return newEntries; // comments stay with their entry
    }
    const otherSpaces = findSpaces(newFirst) ?? findSpaces(oldEntries[1]) ?? (firstSpaces || " ");
    return newEntries.map((entry) => {
        switch (entry) {
            case newFirst:
                return replaceSpaces(entry, firstSpaces);
            case oldFirst:
                return replaceSpaces(entry, otherSpaces);
            default:
                return entry;
        }
    });
}

// undefined when there is no original text, or when it holds a comment
function findSpaces(entry: Entry | undefined): string | undefined {
    const before = entry?.spacing?.before;
    if (before === undefined || before.trim() !== "") {
        return undefined;
    }
    return before;
}

function replaceSpaces<E extends Entry>(entry: E, before: string): E {
    return { ...entry, spacing: { beforeComma: "", afterComma: "", ...entry.spacing, before } };
}

// {} instead of brackets on two lines, once nothing is left inside
function closeUp(container: GroupValue | ListValue): GroupValue | ListValue {
    const isEmpty = getEntries(container).length === 0;
    if (!isEmpty || container.spacing === undefined || container.spacing.beforeClosing.trim() !== "") {
        return container;
    }
    return { ...container, spacing: { ...container.spacing, beforeClosing: "" } };
}
