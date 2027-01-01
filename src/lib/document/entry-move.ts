import { applyClipSettings, buildClip } from "./clip";
import type { JastriDocument } from "./document";
import { addFields, addItems, changeValues, findParent, findValue, removeEntry } from "./edits";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { findEntryLayout, fitEntry } from "./spacing";
import type { EntryLayout } from "./spacing";
import type { Entry, EntrySpacing, Field, JsonValue } from "./value";

/** What a move into another object or list gives. */
export interface EntryMove {
    /** The same document when the entry cannot go there. */
    readonly document: JastriDocument;
    /** Whether the new place could not take every setting of the entry. */
    readonly hasLostSettings: boolean;
}

/**
 * Move a field or item into another object or list. Its value keeps its id, and its comments go with it.
 * Its settings go with it too, unless the new place has settings of its own. A field that becomes an item loses its key
 * and the settings of a field. While the structure is locked, no settings change.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field or item.
 * @param containerId - Id of the object or list to move into, not the one that holds the value now.
 * @param index - Place in it, in [0, number of entries].
 * @param newKey - Key for an item that goes into an object. A field keeps its own, even when the object has it already.
 * @param newValue - The value as the new place takes it, such as a number turned into a text. It gets no settings, as
 * those were for the old one. The value as it is by default.
 * @returns New document. The same one for an unknown id, and for an object or list inside the value itself.
 */
export function moveEntryInto(
    document: JastriDocument,
    valueId: number,
    containerId: number,
    index: number,
    newKey: string,
    newValue?: JsonValue,
): EntryMove {
    const clip = buildClip(document, valueId);
    const source = findParent(document.root, valueId);
    const entry = findEntry(source, valueId);
    if (clip === undefined || source === undefined || entry === undefined || findValue(clip.value, containerId)) {
        return { document, hasLostSettings: false };
    }
    const removed = removeEntry(document, valueId);
    const layout = findEntryLayout(removed, containerId);
    if (layout === undefined) {
        return { document, hasLostSettings: false };
    }
    const value = newValue === undefined ? entry.value : { ...newValue, id: valueId };
    const field = "key" in entry ? { ...entry, value } : { ...entry, value, key: newKey };
    const inserted = insertField(removed, containerId, index, fitEntry(field, layout, document), layout);
    const keepsPlain = document.schema.isLocked || newValue !== undefined;
    const moved = keepsPlain ? inserted : applyClipSettings(inserted, valueId, clip);
    return { document: moved, hasLostSettings: !keepsSettings(document, moved, valueId) };
}

function findEntry(container: JsonValue | undefined, valueId: number): Entry | undefined {
    if (container?.kind === "object") {
        return container.fields.find(({ value }) => value.id === valueId);
    }
    return container?.kind === "list" ? container.items.find(({ value }) => value.id === valueId) : undefined;
}

// a list takes only the value
function insertField(
    document: JastriDocument,
    containerId: number,
    index: number,
    { spacing, ...field }: Field,
    layout: EntryLayout,
): JastriDocument {
    const isObject = findValue(document.root, containerId)?.kind === "object";
    const inserted = isObject
        ? addFields(document, containerId, index, [field])
        : addItems(document, containerId, index, [field.value]);
    if (spacing === undefined) {
        return inserted;
    }
    const root = changeValues(inserted.root, new Set([containerId]), (container) => {
        return giveSpacing(container, field.value.id, spacing, layout, document.lineEnding);
    });
    return { ...inserted, root };
}

// comments around one entry
function giveSpacing(
    container: JsonValue,
    valueId: number,
    entrySpacing: EntrySpacing,
    { outerLine, isOneLine }: EntryLayout,
    lineEnding: string,
): JsonValue {
    if (container.kind !== "object" && container.kind !== "list") {
        return container;
    }
    let { spacing } = container;
    const entryCount = container.kind === "object" ? container.fields.length : container.items.length;
    if (entryCount === 1 && !isOneLine && (spacing?.beforeClosing ?? "").trim() === "") {
        const beforeClosing = lineEnding + outerLine; // {} was on one line
        spacing = { afterOpening: "", hasTrailingComma: false, ...spacing, beforeClosing };
    }
    const giveOwn = <Part extends Entry>(entry: Part): Part => {
        return entry.value.id === valueId ? { ...entry, spacing: entrySpacing } : entry;
    };
    if (container.kind === "object") {
        return { ...container, spacing, fields: container.fields.map(giveOwn) };
    }
    return { ...container, spacing, items: container.items.map(giveOwn) };
}

// ============ settings ============

function keepsSettings(before: JastriDocument, after: JastriDocument, valueId: number): boolean {
    const oldShape = buildClip(before, valueId)?.schema.rootShape ?? EMPTY_SHAPE;
    const newShape = buildClip(after, valueId)?.schema.rootShape ?? EMPTY_SHAPE;
    // items of mixed lists inside the value have their own
    const innerIds = [...before.schema.itemShapes.keys()].filter((id) => id !== valueId);
    return holdsShape(newShape, oldShape) && innerIds.every((id) => after.schema.itemShapes.has(id));
}

// whether a shape has every setting of another one, and maybe more
function holdsShape(shape: Shape, other: Shape): boolean {
    const names = Object.keys(other) as (keyof Shape)[]; // Object.keys gives plain strings
    return names.every((name) => {
        switch (name) {
            case "items":
                return holdsShape(shape.items ?? EMPTY_SHAPE, other.items ?? EMPTY_SHAPE);
            case "fields":
                return [...(other.fields ?? [])].every(([key, fieldShape]) => {
                    return holdsShape(shape.fields?.get(key) ?? EMPTY_SHAPE, fieldShape);
                });
            case "options":
                return other.options === undefined || isSameList(shape.options, other.options);
            default:
                return other[name] === undefined || shape[name] === other[name];
        }
    });
}

function isSameList(texts: readonly string[] | undefined, others: readonly string[]): boolean {
    return texts?.length === others.length && texts.every((text, index) => text === others[index]);
}
