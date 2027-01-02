import { renameKeys } from "../formula/tokens";
import type { JastriDocument } from "./document";
import { fitsItemKind, resolveItemKind } from "./item-kind";
import { EMPTY_SHAPE, dropFieldSettings, isEmptyShape, pickFieldSettings } from "./shape";
import type { FieldSettings, ItemKind, Settings, Shape } from "./shape";
import {
    findHomeValues,
    findOwnHome,
    findPlacedEntries,
    findShapeHome,
    getItemsHome,
    isSharedHome,
    readHomeShape,
    writeHomeShape,
} from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { findItemTemplate, resolveItemShape } from "./template";
import type { Template } from "./template";
import type { Entry, Field, JsonValue, ListValue, ObjectValue } from "./value";

// Every edit takes a document and returns a new one, which shares all unchanged parts.
// An edit with nothing to change returns the document it was given.

/** One change to a document. Takes the document and returns the new one. */
export type Edit = (document: JastriDocument) => JastriDocument;

/** Settings that a rename moves or changes, from before its first letter. */
export interface RenameStart {
    /** Key of the field. */
    readonly key: string;
    /** Settings that go with the field, with the link to a template that its value follows. */
    readonly shape: Shape;
    /** Formulas in the same object, by the key of their field. They may use the field. */
    readonly formulas: ReadonlyMap<string, string>;
}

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
 * Document with one value replaced by one of another type. The id, key, and place stay.
 * The settings and the link to a template go, unless other values share them. A list made of the value gives them to its
 * items. The settings of the field itself, such as its description, stay. So does the item type of the list around it.
 *
 * @param document - Document to edit.
 * @param id - Id of the value to replace.
 * @param newValue - Value to put in its place. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no value has the id.
 */
export function retypeValue(document: JastriDocument, id: number, newValue: JsonValue): JastriDocument {
    const oldHome = findOwnHome(document, id);
    const oldShape = oldHome === undefined ? EMPTY_SHAPE : readHomeShape(document.schema, oldHome);
    const replaced = dropUnusedItemShapes(replaceValue(document, id, newValue));
    const home = findOwnHome(replaced, id);
    if (home === undefined || isSharedHome(home)) {
        return replaced;
    }
    const fieldSettings = pickFieldSettings(oldShape);
    const itemShape = dropFieldSettings(oldShape);
    const isWrapped = newValue.kind === "list" && newValue.items.length > 0 && !isEmptyShape(itemShape);
    if (!isWrapped) {
        return writeHomeShape(replaced, home, fieldSettings);
    }
    const { templateKey } = oldShape;
    const links = templateKey === undefined ? { items: itemShape } : { itemTemplateKey: templateKey };
    return writeHomeShape(replaced, home, { ...fieldSettings, ...links });
}

/**
 * Settings of one value. All items of a list of one type share theirs.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Shape, empty without settings and for an unknown id.
 */
export function resolveShape(content: Content, id: number): Shape {
    const home = findShapeHome(content, id);
    return home === undefined ? EMPTY_SHAPE : readHomeShape(content.schema, home);
}

/**
 * Values that share the settings of one value, such as every price in a list of dishes.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Values in file order, the one with the id included. None for an unknown id.
 */
export function findSharingValues(content: Content, id: number): readonly JsonValue[] {
    const home = findShapeHome(content, id);
    return home === undefined ? [] : findHomeValues(content, home);
}

/**
 * Document with some settings of one value changed. The value stays.
 * Inside a list of one type, this reaches every item.
 *
 * @param document - Document to edit.
 * @param id - Id of the value.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when nothing changes or no value has the id.
 */
export function changeSettings(document: JastriDocument, id: number, settings: Settings): JastriDocument {
    const home = findShapeHome(document, id);
    if (home === undefined) {
        return document;
    }
    const shape = readHomeShape(document.schema, home);
    const names = Object.keys(settings) as (keyof Settings)[]; // Object.keys gives plain strings
    if (names.every((name) => shape[name] === settings[name])) {
        return document;
    }
    return writeHomeShape(document, home, { ...shape, ...settings });
}

/**
 * Document with some settings of a field changed. They stay with the field when its value follows a template.
 * Inside a template or a list of one type, this reaches the same field everywhere.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when nothing changes or no field holds the value.
 */
export function changeFieldSettings(
    document: JastriDocument,
    valueId: number,
    settings: FieldSettings,
): JastriDocument {
    const home = findOwnHome(document, valueId);
    if (home === undefined || findParent(document.root, valueId)?.kind !== "object") {
        return document;
    }
    const shape = readHomeShape(document.schema, home);
    const names = Object.keys(settings) as (keyof FieldSettings)[]; // Object.keys gives plain strings
    if (names.every((name) => shape[name] === settings[name])) {
        return document;
    }
    return writeHomeShape(document, home, { ...shape, ...settings });
}

/**
 * Items of a list, and of every list that shares its settings, such as the tags of every dish. Not of the other
 * lists that follow the same template.
 *
 * @param content - Values and settings.
 * @param listId - Id of the list.
 * @returns Values in file order. None for an unknown id.
 */
export function findItems(content: Content, listId: number): readonly JsonValue[] {
    const home = findShapeHome(content, listId);
    return home === undefined ? [] : findHomeValues(content, getItemsHome(home));
}

/**
 * Document with some settings that the items of a list share changed. The values stay. The list may be empty.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list, which is of one type.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when no value has the id.
 */
export function changeItemSettings(document: JastriDocument, listId: number, settings: Settings): JastriDocument {
    const home = findShapeHome(document, listId);
    if (home === undefined) {
        return document;
    }
    const listShape = readHomeShape(document.schema, home);
    const items = { ...listShape.items, ...settings };
    return writeHomeShape(document, home, { ...listShape, items: isEmptyShape(items) ? undefined : items });
}

/**
 * Document with every item of a list turned into one kind, and with it the lists that share its settings.
 * Ids and places stay. The settings of the items go when they were of another kind or differed, and when the list
 * follows a template from now on. One that stops following keeps a copy of them.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param itemType - New kind of the items, or a template of the document to follow.
 * @param convert - Gives the new value of an item. Not called for one that fits already.
 * @returns New document, or the same document when no list has the id.
 */
export function retypeItems(
    document: JastriDocument,
    listId: number,
    itemType: Exclude<ItemKind, "mixed"> | Template,
    convert: (value: JsonValue) => JsonValue,
): JastriDocument {
    const home = findShapeHome(document, listId);
    const list = findValue(document.root, listId);
    if (home === undefined || list?.kind !== "list") {
        return document;
    }
    const itemKind = typeof itemType === "string" ? itemType : itemType.value.kind;
    const itemIds = new Set(findHomeValues(document, getItemsHome(home)).map(({ id }) => id));
    const root = changeValues(document.root, itemIds, (value) => {
        return fitsItemKind(value.kind, itemKind) ? value : { ...convert(value), id: value.id };
    });
    const itemShapes = new Map(document.schema.itemShapes);
    for (const id of itemIds) {
        itemShapes.delete(id); // shared from now on
    }
    const retyped = dropUnusedItemShapes({ ...document, root, schema: { ...document.schema, itemShapes } });

    const { templates } = document.schema;
    const shape = readHomeShape(document.schema, home);
    if (typeof itemType !== "string") {
        const itemTemplateKey = itemType.key;
        return writeHomeShape(retyped, home, { ...shape, itemKind: undefined, itemTemplateKey, items: undefined });
    }
    const oldKind = resolveItemKind(list, shape, templates);
    const oldItems = resolveItemShape(templates, shape);
    let items: Shape | undefined = isEmptyShape(oldItems) ? undefined : oldItems;
    if (oldKind !== undefined && oldKind !== "mixed" && itemKind !== oldKind) {
        items = itemKind === "list" ? wrapItems(shape, items) : undefined;
    }
    return writeHomeShape(retyped, home, { ...shape, itemKind, itemTemplateKey: undefined, items });
}

// settings of the lists that the items became, one each
function wrapItems({ itemTemplateKey }: Shape, items: Shape | undefined): Shape | undefined {
    if (itemTemplateKey !== undefined) {
        return { itemTemplateKey };
    }
    return items === undefined ? undefined : { items };
}

/**
 * Document with the settings of one value copied to another, such as a duplicate. A copy follows the same template.
 *
 * @param document - Document to edit.
 * @param sourceId - Id of the value to copy from.
 * @param targetId - Id of the value to copy to.
 * @returns New document, or the same document when there are no settings to copy, as in a list of one type.
 */
export function copyShape(document: JastriDocument, sourceId: number, targetId: number): JastriDocument {
    const sourceHome = findOwnHome(document, sourceId);
    const targetHome = findOwnHome(document, targetId);
    const source = findValue(document.root, sourceId);
    const target = findValue(document.root, targetId);
    if (sourceHome === undefined || targetHome === undefined || source === undefined || target === undefined) {
        return document;
    }
    const copied = writeHomeShape(document, targetHome, readHomeShape(document.schema, sourceHome));
    if (copied.schema.itemShapes.size === 0) {
        return copied;
    }
    const itemShapes = new Map(copied.schema.itemShapes);
    copyItemShapes(source, target, copied.schema.itemShapes, itemShapes);
    if (itemShapes.size === copied.schema.itemShapes.size) {
        return copied;
    }
    return { ...copied, schema: { ...copied.schema, itemShapes } };
}

/**
 * Give the settings of the items inside a value to the same items inside a copy of it.
 *
 * @param source - Value that was copied.
 * @param target - Its copy. It may hold less, but nothing in another place.
 * @param sourceShapes - Settings of the items of mixed lists in the source, by the id of the item.
 * @param itemShapes - Receives the settings, by the id of the item in the copy.
 */
export function copyItemShapes(
    source: JsonValue,
    target: JsonValue,
    sourceShapes: ReadonlyMap<number, Shape>,
    itemShapes: Map<number, Shape>,
): void {
    const isContainer = source.kind === "object" || source.kind === "list";
    if (!isContainer || (target.kind !== "object" && target.kind !== "list")) {
        return;
    }
    const sourceEntries = getEntries(source);
    for (const [index, { value }] of getEntries(target).entries()) {
        const sourceValue = sourceEntries[index].value;
        const shape = sourceShapes.get(sourceValue.id);
        if (shape !== undefined) {
            itemShapes.set(value.id, shape);
        }
        copyItemShapes(sourceValue, value, sourceShapes, itemShapes);
    }
}

/**
 * Document with a field added to an object.
 *
 * @param document - Document to edit.
 * @param objectId - Id of the object.
 * @param index - Place of the new field, in [0, number of fields].
 * @param key - Key of the new field.
 * @param value - Value of the new field. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no object has the id.
 */
export function addField(
    document: JastriDocument,
    objectId: number,
    index: number,
    key: string,
    value: JsonValue,
): JastriDocument {
    return addFields(document, objectId, index, [{ key, value }]);
}

/**
 * Document with several fields added to an object.
 *
 * @param document - Document to edit.
 * @param objectId - Id of the object.
 * @param index - Place of the first new field, in [0, number of fields].
 * @param newFields - Fields to add, in order. Their values may not be in the document yet.
 * @returns New document, or the same document when no object has the id.
 */
export function addFields(
    document: JastriDocument,
    objectId: number,
    index: number,
    newFields: readonly Field[],
): JastriDocument {
    const root = changeValue(document.root, objectId, (object) => {
        if (object.kind !== "object") {
            return object;
        }
        const fields = insertAt(object.fields, index, newFields);
        return { ...object, fields: respace(object.fields, fields) };
    });
    return replaceRoot(document, root);
}

/**
 * Document with an item added to a list. The item type of the list stays, also when the item is of another kind.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param index - Place of the new item, in [0, number of items].
 * @param value - Value of the new item. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no list has the id.
 */
export function addItem(document: JastriDocument, listId: number, index: number, value: JsonValue): JastriDocument {
    return addItems(document, listId, index, [value]);
}

/**
 * Document with several items added to a list. The item type of the list stays, also when an item is of another kind.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param index - Place of the first new item, in [0, number of items].
 * @param values - Values of the new items, in order. They may not be in the document yet.
 * @returns New document, or the same document when no list has the id.
 */
export function addItems(
    document: JastriDocument,
    listId: number,
    index: number,
    values: readonly JsonValue[],
): JastriDocument {
    const list = findValue(document.root, listId);
    if (list?.kind !== "list") {
        return document;
    }
    const newItems = values.map((value) => ({ value }));
    const items = insertAt(list.items, index, newItems);
    const root = changeValue(document.root, listId, () => ({ ...list, items: respace(list.items, items) }));
    return replaceRoot(document, root);
}

/**
 * Document with one field renamed. A key that another field already has is not refused.
 * Its settings go with it. Other fields that share them keep them under the old key, and fields that had the new key
 * keep their own. A template keeps its settings when a copy renames a field.
 * The formulas that use the field get the new key, unless other fields that share the formulas still have the old one.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param key - New key.
 * @param keySource - Original quoted key, to go back to the exact text of the file.
 * @param start - Settings from `findRenameStart`. When a key is typed letter by letter, pass those from before the first
 * letter, as a key on the way may belong to other fields. Defaults to the current ones.
 * @returns New document, or the same document when no field holds the value.
 */
export function renameField(
    document: JastriDocument,
    valueId: number,
    key: string,
    keySource?: string,
    start: RenameStart | undefined = findRenameStart(document, valueId),
): JastriDocument {
    const object = findParent(document.root, valueId);
    if (object?.kind !== "object") {
        return document;
    }
    const fields = object.fields.map((field) => {
        if (field.value.id !== valueId) {
            return field;
        }
        return { ...field, key, keySource };
    });
    const root = changeValue(document.root, object.id, () => ({ ...object, fields }));
    const renamed = replaceRoot(document, root);

    const oldHome = findOwnHome(document, valueId);
    const newHome = findOwnHome(renamed, valueId);
    const isInTemplate = oldHome?.templateKey !== undefined;
    if (oldHome === undefined || newHome === undefined || start === undefined || isInTemplate) {
        return renamed;
    }
    let moved = isHomeUsed(renamed, oldHome) ? renamed : writeHomeShape(renamed, oldHome, EMPTY_SHAPE);
    if (findHomeValues(renamed, newHome).length === 1) {
        moved = writeHomeShape(moved, newHome, start.shape);
    }
    return renameInFormulas(moved, valueId, newHome, key, start);
}

// starts from the formulas before the first letter, so a name that is typed back gives them back as they were
function renameInFormulas(
    document: JastriDocument,
    valueId: number,
    home: ShapeHome,
    newKey: string,
    { key: oldKey, formulas }: RenameStart,
): JastriDocument {
    if (formulas.size === 0) {
        return document;
    }
    const objectHome = { ...home, place: home.place.slice(0, -1) };
    const oldHome = { ...home, place: [...objectHome.place, oldKey] };
    const isOldKeyUsed = findHomeValues(document, oldHome).some(({ id }) => id !== valueId);
    const newKeys = new Map(isOldKeyUsed ? [] : [[oldKey, newKey]]);
    const objectShape = readHomeShape(document.schema, objectHome);
    const fields = new Map(objectShape.fields);
    let isChanged = false;
    for (const [fieldKey, oldFormula] of formulas) {
        const shape = fields.get(fieldKey);
        const formula = renameKeys(oldFormula, (path) => (path.length === 1 ? newKeys.get(path[0]) : undefined));
        if (shape?.formula !== undefined && shape.formula !== formula) {
            fields.set(fieldKey, { ...shape, formula });
            isChanged = true;
        }
    }
    return isChanged ? writeHomeShape(document, objectHome, { ...objectShape, fields }) : document;
}

/**
 * Settings that a rename of a field moves or changes.
 *
 * @param content - Values and settings.
 * @param valueId - Id of the value in the field.
 * @returns Settings, undefined when no field holds the value.
 */
export function findRenameStart(content: Content, valueId: number): RenameStart | undefined {
    const home = findOwnHome(content, valueId);
    const key = home?.place.at(-1);
    if (home === undefined || typeof key !== "string") {
        return undefined;
    }
    const objectShape = readHomeShape(content.schema, { ...home, place: home.place.slice(0, -1) });
    const formulas = new Map<string, string>();
    for (const [fieldKey, { formula }] of objectShape.fields ?? []) {
        if (formula !== undefined) {
            formulas.set(fieldKey, formula);
        }
    }
    return { key, shape: readHomeShape(content.schema, home), formulas };
}

/**
 * Document without one field or item. Its comments go with it, and so do its settings when nothing else shares them.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field or item.
 * @returns New document, or the same document when no field or item holds the value.
 */
export function removeEntry(document: JastriDocument, valueId: number): JastriDocument {
    return removeEntries(document, new Set([valueId]));
}

/**
 * Document without several fields and items. Their comments go with them, and so do their settings when nothing else
 * shares them. A list that gets empty keeps its item type.
 *
 * @param document - Document to edit.
 * @param valueIds - Ids of the values in the fields and items. One may be inside another.
 * @returns New document, or the same document when no field or item holds the values.
 */
export function removeEntries(document: JastriDocument, valueIds: ReadonlySet<number>): JastriDocument {
    const outerIds = findOuterIds(document.root, valueIds);
    const placedEntries = findPlacedEntries(document, outerIds);
    const containers = new Set(placedEntries.map(({ container }) => container));
    const containerIds = new Set([...containers].map(({ id }) => id));
    let typed = document;
    for (const container of containers) {
        if (container.kind === "list" && container.items.every(({ value }) => outerIds.has(value.id))) {
            typed = keepItemKind(typed, container);
        }
    }
    const root = changeValues(document.root, containerIds, (value) => {
        if (value.kind !== "object" && value.kind !== "list") {
            return value;
        }
        const changed = changeEntries(value, (entries) => {
            const kept = entries.filter((entry) => !outerIds.has(entry.value.id));
            return respace(entries, kept);
        });
        return closeUp(changed);
    });
    const removed = dropUnusedItemShapes(replaceRoot(typed, root));
    let cleaned = removed;
    for (const { container, home } of placedEntries) {
        // a list keeps the settings that its items share, for the next one
        if (container.kind === "object" && !isHomeUsed(removed, home)) {
            cleaned = writeHomeShape(cleaned, home, EMPTY_SHAPE);
        }
    }
    return cleaned;
}

/**
 * Values that are not inside another one of them.
 *
 * @param value - Value to look in, such as the root.
 * @param ids - Ids of the values.
 * @returns Ids in file order, without those of unknown values.
 */
export function findOuterIds(value: JsonValue, ids: ReadonlySet<number>): ReadonlySet<number> {
    const outerIds = new Set<number>();
    addOuterIds(value, ids, outerIds);
    return outerIds;
}

function addOuterIds(value: JsonValue, ids: ReadonlySet<number>, outerIds: Set<number>): void {
    if (ids.has(value.id)) {
        outerIds.add(value.id);
        return;
    }
    const entries = value.kind === "object" || value.kind === "list" ? getEntries(value) : [];
    for (const entry of entries) {
        addOuterIds(entry.value, ids, outerIds);
    }
}

/**
 * Document with one field or item moved inside its object or list. Its comments go with it.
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
        return insertAt(others, index, [entry]);
    });
}

/**
 * Value with an id.
 *
 * @param value - Value to look in, such as the root.
 * @param id - Id of the value.
 * @returns Value, undefined for an unknown id.
 */
export function findValue(value: JsonValue, id: number): JsonValue | undefined {
    if (value.id === id) {
        return value;
    }
    const entries = value.kind === "object" || value.kind === "list" ? getEntries(value) : [];
    for (const entry of entries) {
        const found = findValue(entry.value, id);
        if (found !== undefined) {
            return found;
        }
    }
    return undefined;
}

/**
 * Object or list that directly holds a value.
 *
 * @param root - Root of the document.
 * @param valueId - Id of the value.
 * @returns Object or list, undefined for the root and for an unknown id.
 */
export function findParent(root: JsonValue, valueId: number): ObjectValue | ListValue | undefined {
    if (root.kind !== "object" && root.kind !== "list") {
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

/**
 * Value with several values in it changed in one pass, the ones inside another first.
 *
 * @param value - Value to look in, such as the root.
 * @param ids - Ids of the values to change.
 * @param change - Receives one of the values and returns the new one.
 * @returns New value, or the same value when nothing changes.
 */
export function changeValues(
    value: JsonValue,
    ids: ReadonlySet<number>,
    change: (value: JsonValue) => JsonValue,
): JsonValue {
    let changed = value;
    if (value.kind === "object" || value.kind === "list") {
        changed = changeEntries(value, (entries) => {
            const newEntries = entries.map((entry) => {
                const newValue = changeValues(entry.value, ids, change);
                return newValue === entry.value ? entry : { ...entry, value: newValue };
            });
            return newEntries.every((entry, index) => entry === entries[index]) ? entries : newEntries;
        });
    }
    return ids.has(value.id) ? change(changed) : changed;
}

function getEntries(container: ObjectValue | ListValue): readonly Entry[] {
    if (container.kind === "object") {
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

// replaces one value and every object and list above it
function changeValue(value: JsonValue, id: number, change: (value: JsonValue) => JsonValue): JsonValue {
    if (value.id === id) {
        return change(value);
    }
    if (value.kind !== "object" && value.kind !== "list") {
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

// changes the object or list that holds a value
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

// the same object or list when the entries did not change
function changeEntries(container: ObjectValue | ListValue, change: ChangeEntries): ObjectValue | ListValue {
    if (container.kind === "object") {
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

function insertAt<E>(entries: readonly E[], index: number, newEntries: readonly E[]): readonly E[] {
    return [...entries.slice(0, index), ...newEntries, ...entries.slice(index)];
}

// ==========================
// shapes
// ==========================

// without the setting, the items tell what a list is, and none are left
function keepItemKind(document: JastriDocument, list: ListValue): JastriDocument {
    const { templates } = document.schema;
    const shape = resolveShape(document, list.id);
    const itemKind = resolveItemKind(list, shape, templates);
    if (itemKind === undefined || shape.itemKind !== undefined || findItemTemplate(templates, shape) !== undefined) {
        return document;
    }
    // other lists that share the setting may hold something else
    const isShared = findItems(document, list.id).every(({ kind }) => fitsItemKind(kind, itemKind));
    return isShared ? changeSettings(document, list.id, { itemKind }) : document;
}

// whether the shape at a home has to stay. The one in a template always does, it is for new items too
function isHomeUsed(document: JastriDocument, home: ShapeHome): boolean {
    if (home.base === undefined) {
        return true;
    }
    const base = findValue(document.root, home.base.id); // an edit made a new record of it
    return base !== undefined && findHomeValues(document, { ...home, base }).length > 0;
}

/**
 * Document without the settings of items that are gone. Undo brings them back, since the history keeps the old schema.
 *
 * @param document - Document after items were removed.
 * @returns New document, or the same document when every item with settings is there.
 */
export function dropUnusedItemShapes(document: JastriDocument): JastriDocument {
    const { itemShapes } = document.schema;
    if (itemShapes.size === 0) {
        return document;
    }
    const used = new Map<number, Shape>();
    addUsedItemShapes(document.root, itemShapes, used);
    if (used.size === itemShapes.size) {
        return document;
    }
    return { ...document, schema: { ...document.schema, itemShapes: used } };
}

function addUsedItemShapes(value: JsonValue, itemShapes: ReadonlyMap<number, Shape>, used: Map<number, Shape>): void {
    if (value.kind !== "object" && value.kind !== "list") {
        return;
    }
    for (const entry of getEntries(value)) {
        const shape = "key" in entry ? undefined : itemShapes.get(entry.value.id);
        if (shape !== undefined) {
            used.set(entry.value.id, shape);
        }
        addUsedItemShapes(entry.value, itemShapes, used);
    }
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
function closeUp(container: ObjectValue | ListValue): ObjectValue | ListValue {
    const isEmpty = getEntries(container).length === 0;
    if (!isEmpty || container.spacing === undefined || container.spacing.beforeClosing.trim() !== "") {
        return container;
    }
    return { ...container, spacing: { ...container.spacing, beforeClosing: "" } };
}
