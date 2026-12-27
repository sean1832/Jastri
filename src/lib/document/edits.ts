import type { Entry, GroupValue, JsonValue, ListValue } from "./value";

// Every edit takes the root and returns a new one, which shares all unchanged parts.
// An edit with nothing to change returns the root it was given.

/** One change to a document. Takes the root and returns the new one. */
export type Edit = (root: JsonValue) => JsonValue;

type ChangeEntries = <E extends Entry>(entries: readonly E[]) => readonly E[];

/**
 * Root with one value replaced. The id, key, and place stay.
 *
 * @param root - Root of the document.
 * @param id - Id of the value to replace.
 * @param newValue - Value to put in its place. Pass a duplicate through `copyValue` first.
 * @returns New root, or the same root when no value has the id.
 */
export function replaceValue(root: JsonValue, id: number, newValue: JsonValue): JsonValue {
    return changeValue(root, id, () => ({ ...newValue, id }));
}

/**
 * Root with a field added to a group.
 *
 * @param root - Root of the document.
 * @param groupId - Id of the group.
 * @param index - Place of the new field, in [0, number of fields].
 * @param key - Key of the new field.
 * @param value - Value of the new field. Pass a duplicate through `copyValue` first.
 * @returns New root, or the same root when no group has the id.
 */
export function addField(root: JsonValue, groupId: number, index: number, key: string, value: JsonValue): JsonValue {
    return changeValue(root, groupId, (group) => {
        if (group.kind !== "group") {
            return group;
        }
        const fields = insertAt(group.fields, index, { key, value });
        return { ...group, fields: respace(group.fields, fields) };
    });
}

/**
 * Root with an item added to a list.
 *
 * @param root - Root of the document.
 * @param listId - Id of the list.
 * @param index - Place of the new item, in [0, number of items].
 * @param value - Value of the new item. Pass a duplicate through `copyValue` first.
 * @returns New root, or the same root when no list has the id.
 */
export function addItem(root: JsonValue, listId: number, index: number, value: JsonValue): JsonValue {
    return changeValue(root, listId, (list) => {
        if (list.kind !== "list") {
            return list;
        }
        const items = insertAt(list.items, index, { value });
        return { ...list, items: respace(list.items, items) };
    });
}

/**
 * Root with one field renamed. A key that another field already has is not refused.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the field.
 * @param key - New key.
 * @param keySource - Original quoted key, to go back to the exact text of the file.
 * @returns New root, or the same root when no field holds the value.
 */
export function renameField(root: JsonValue, valueId: number, key: string, keySource?: string): JsonValue {
    const group = findParent(root, valueId);
    if (group?.kind !== "group") {
        return root;
    }
    const fields = group.fields.map((field) => {
        if (field.value.id !== valueId) {
            return field;
        }
        return { ...field, key, keySource };
    });
    return changeValue(root, group.id, () => ({ ...group, fields }));
}

/**
 * Root without one field or item. Its comments go with it.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the field or item.
 * @returns New root, or the same root when no field or item holds the value.
 */
export function removeEntry(root: JsonValue, valueId: number): JsonValue {
    return changeSiblings(root, valueId, (entries) => entries.filter((entry) => entry.value.id !== valueId));
}

/**
 * Root with one field or item moved inside its group or list. Its comments go with it.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value in the field or item.
 * @param index - Final place, in [0, number of entries - 1].
 * @returns New root, or the same root when the place does not change or no field or item holds the value.
 */
export function moveEntry(root: JsonValue, valueId: number, index: number): JsonValue {
    return changeSiblings(root, valueId, (entries) => {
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
function changeSiblings(root: JsonValue, valueId: number, change: ChangeEntries): JsonValue {
    const parent = findParent(root, valueId);
    if (parent === undefined) {
        return root;
    }
    const changed = changeEntries(parent, (entries) => respace(entries, change(entries)));
    return changeValue(root, parent.id, () => closeUp(changed));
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
