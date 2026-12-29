import type { JastriDocument } from "./document";
import { fitsItemKind, resolveItemKind } from "./item-kind";
import { buildTemplateKey } from "./schema";
import type { Schema } from "./schema";
import { EMPTY_SHAPE, EVERY_ITEM, findShape, replaceShape } from "./shape";
import type { ItemKind, Place, Settings, Shape } from "./shape";
import { copyBlank, findItemTemplate } from "./template";
import type { Template } from "./template";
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
 * Document with one value replaced by one of another type. The id, key, and place stay.
 * The settings go, unless other items share them. A list made of the value gives them to its items.
 * A list of one kind that gets an item of another kind becomes a mixed list.
 *
 * @param document - Document to edit.
 * @param id - Id of the value to replace.
 * @param newValue - Value to put in its place. Pass a duplicate through `copyValue` first.
 * @returns New document, or the same document when no value has the id.
 */
export function retypeValue(document: JastriDocument, id: number, newValue: JsonValue): JastriDocument {
    const replaced = replaceValue(document, id, newValue);
    const place = findPlace(document.root, id);
    if (place === undefined) {
        return replaced;
    }
    if (place.at(-1) === EVERY_ITEM) {
        return admitItem(replaced, place.slice(0, -1), newValue);
    }
    if (place.includes(EVERY_ITEM)) {
        return replaced;
    }
    const isWrapped = newValue.kind === "list" && newValue.items.length > 0;
    return placeShape(replaced, place, isWrapped ? { items: findPlacedShape(document.schema, place) } : EMPTY_SHAPE);
}

/**
 * Settings of one value. All items of a list share theirs.
 *
 * @param document - Document that holds the value.
 * @param id - Id of the value.
 * @returns Shape, empty without settings and for an unknown id.
 */
export function resolveShape(document: JastriDocument, id: number): Shape {
    const place = findPlace(document.root, id);
    return place === undefined ? EMPTY_SHAPE : findPlacedShape(document.schema, place);
}

/**
 * Values that share the settings of one value, such as every price in a list of dishes.
 *
 * @param document - Document that holds the value.
 * @param id - Id of the value.
 * @returns Values in file order, the one with the id included. None for an unknown id.
 */
export function findSharingValues(document: JastriDocument, id: number): readonly JsonValue[] {
    const place = findPlace(document.root, id);
    return place === undefined ? [] : findValuesAt(document.root, place);
}

/**
 * Document with some settings of one value changed. The value stays. Inside a list, this reaches every item.
 *
 * @param document - Document to edit.
 * @param id - Id of the value.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when nothing changes or no value has the id.
 */
export function changeSettings(document: JastriDocument, id: number, settings: Settings): JastriDocument {
    const place = findPlace(document.root, id);
    if (place === undefined) {
        return document;
    }
    const shape = findPlacedShape(document.schema, place);
    const names = Object.keys(settings) as (keyof Settings)[]; // Object.keys gives plain strings
    if (names.every((name) => shape[name] === settings[name])) {
        return document;
    }
    return placeShape(document, place, { ...shape, ...settings });
}

/**
 * Items of a list, and of every list that shares its settings, such as the tags of every dish.
 *
 * @param root - Root of the document.
 * @param listId - Id of the list.
 * @returns Values in file order. None for an unknown id.
 */
export function findItems(root: JsonValue, listId: number): readonly JsonValue[] {
    const place = findPlace(root, listId);
    return place === undefined ? [] : findValuesAt(root, [...place, EVERY_ITEM]);
}

/**
 * Document with some settings of the items of a list changed. The values stay. The list may be empty.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param settings - Settings to change. Undefined removes a setting, one left out stays.
 * @returns New document, or the same document when no value has the id.
 */
export function changeItemSettings(document: JastriDocument, listId: number, settings: Settings): JastriDocument {
    const listPlace = findPlace(document.root, listId);
    if (listPlace === undefined) {
        return document;
    }
    const place: Place = [...listPlace, EVERY_ITEM];
    return placeShape(document, place, { ...findPlacedShape(document.schema, place), ...settings });
}

/**
 * Document with every item of a list turned into one kind, and with it the lists that share its settings.
 * Ids and places stay. The settings of the items go when they were of another kind.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list. It follows no template.
 * @param itemKind - New kind of the items. Mixed changes no item.
 * @param convert - Gives the new value of an item. Not called for one that fits already.
 * @returns New document, or the same document when no list has the id.
 */
export function retypeItems(
    document: JastriDocument,
    listId: number,
    itemKind: ItemKind,
    convert: (value: JsonValue) => JsonValue,
): JastriDocument {
    const place = findPlace(document.root, listId);
    const list = place && findValuesAt(document.root, place).find(({ id }) => id === listId);
    if (place === undefined || list?.kind !== "list") {
        return document;
    }
    const root = changeValuesAt(document.root, [...place, EVERY_ITEM], (value) => {
        return fitsItemKind(value.kind, itemKind) ? value : { ...convert(value), id: value.id };
    });
    const shape = findPlacedShape(document.schema, place);
    const oldKind = resolveItemKind(list, shape);
    let items = shape.items;
    if (itemKind !== "mixed" && oldKind !== "mixed" && itemKind !== oldKind) {
        items = itemKind === "list" && shape.items !== undefined ? { items: shape.items } : undefined;
    }
    return placeShape(replaceRoot(document, root), place, { ...shape, itemKind, items });
}

/**
 * Document with the settings of one value copied to another, such as a duplicate.
 *
 * @param document - Document to edit.
 * @param sourceId - Id of the value to copy from.
 * @param targetId - Id of the value to copy to.
 * @returns New document, or the same document when there are no settings to copy, as between items of one list.
 */
export function copyShape(document: JastriDocument, sourceId: number, targetId: number): JastriDocument {
    const targetPlace = findPlace(document.root, targetId);
    if (targetPlace === undefined) {
        return document;
    }
    return placeShape(document, targetPlace, resolveShape(document, sourceId));
}

/**
 * Document with a new template made from one item, which the list of the item then follows. No value changes.
 * The template takes over the settings of the items.
 *
 * @param document - Document to edit.
 * @param itemId - Id of the value of the item.
 * @param name - Name of the template.
 * @returns New document, or the same document when the value is not a group or list in a list.
 */
export function makeItemTemplate(document: JastriDocument, itemId: number, name: string): JastriDocument {
    const list = findParent(document.root, itemId);
    const listPlace = list && findPlace(document.root, list.id);
    if (list?.kind !== "list" || listPlace === undefined) {
        return document;
    }
    const item = list.items.find(({ value }) => value.id === itemId)?.value;
    if (item?.kind !== "group" && item?.kind !== "list") {
        return document;
    }
    const key = buildTemplateKey(document.schema, name);
    const template = { key, name, value: copyBlank(item), shape: resolveShape(document, itemId) };
    const templates = [...document.schema.templates, template];
    const withTemplate = { ...document, schema: { ...document.schema, templates } };
    const listShape = findPlacedShape(document.schema, listPlace);
    return placeShape(withTemplate, listPlace, {
        ...listShape,
        itemKind: undefined,
        itemTemplateKey: key,
        items: undefined,
    });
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
 * Document with an item added to a list. A list of one kind that gets an item of another kind becomes a mixed list.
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
    const added = replaceRoot(document, root);
    const place = findPlace(document.root, listId);
    return place === undefined ? added : admitItem(added, place, value);
}

/**
 * Document with one field renamed. A key that another field already has is not refused.
 * Its settings go with it, unless other fields with the old key share them or fields with the new key have their own.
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

    const oldPlace = findPlace(document.root, valueId);
    const newPlace = findPlace(root, valueId);
    if (oldPlace === undefined || newPlace === undefined || isPlaceUsed(renamed, oldPlace)) {
        return renamed;
    }
    const dropped = placeShape(renamed, oldPlace, EMPTY_SHAPE);
    if (findValuesAt(root, newPlace).length > 1) {
        return dropped;
    }
    return placeShape(dropped, newPlace, findPlacedShape(document.schema, oldPlace));
}

/**
 * Document without one field or item. Its comments go with it, and so do its settings when nothing else shares them.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field or item.
 * @returns New document, or the same document when no field or item holds the value.
 */
export function removeEntry(document: JastriDocument, valueId: number): JastriDocument {
    const removed = changeSiblings(document, valueId, (entries) =>
        entries.filter((entry) => entry.value.id !== valueId),
    );
    const place = findPlace(document.root, valueId);
    if (place === undefined || place.at(-1) === EVERY_ITEM || isPlaceUsed(removed, place)) {
        return removed; // a list keeps the settings of its items, for the next one
    }
    return placeShape(removed, place, EMPTY_SHAPE);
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

// undefined for an unknown id
function findPlace(value: JsonValue, id: number): Place | undefined {
    if (value.id === id) {
        return [];
    }
    if (value.kind !== "group" && value.kind !== "list") {
        return undefined;
    }
    for (const entry of getEntries(value)) {
        const innerPlace = findPlace(entry.value, id);
        if (innerPlace !== undefined) {
            return ["key" in entry ? entry.key : EVERY_ITEM, ...innerPlace];
        }
    }
    return undefined;
}

// several inside a list, or when a file repeats a key
function findValuesAt(value: JsonValue, place: Place): readonly JsonValue[] {
    if (place.length === 0) {
        return [value];
    }
    const [step, ...innerPlace] = place;
    if (step === EVERY_ITEM) {
        const items = value.kind === "list" ? value.items : [];
        return items.flatMap((item) => findValuesAt(item.value, innerPlace));
    }
    const fields = value.kind === "group" ? value.fields.filter(({ key }) => key === step) : [];
    return fields.flatMap((field) => findValuesAt(field.value, innerPlace));
}

// changes the values that findValuesAt finds, in one pass
function changeValuesAt(value: JsonValue, place: Place, change: (value: JsonValue) => JsonValue): JsonValue {
    if (place.length === 0) {
        return change(value);
    }
    if (value.kind !== "group" && value.kind !== "list") {
        return value;
    }
    const [step, ...innerPlace] = place;
    return changeEntries(value, (entries) => {
        const changed = entries.map((entry) => {
            const entryStep = "key" in entry ? entry.key : EVERY_ITEM;
            const newValue = entryStep === step ? changeValuesAt(entry.value, innerPlace, change) : entry.value;
            return newValue === entry.value ? entry : { ...entry, value: newValue };
        });
        return changed.every((entry, index) => entry === entries[index]) ? entries : changed;
    });
}

// the user may put anything into a list, one of a single kind then becomes mixed
function admitItem(document: JastriDocument, listPlace: Place, value: JsonValue): JastriDocument {
    const listShape = findPlacedShape(document.schema, listPlace);
    if (fitsItemKind(value.kind, listShape.itemKind)) {
        return document;
    }
    return placeShape(document, listPlace, { ...listShape, itemKind: "mixed" });
}

// whether the shape of a place has to stay. The one in a template always does, it is for new items too
function isPlaceUsed(document: JastriDocument, place: Place): boolean {
    return (
        findShapeHome(document.schema, place).template !== undefined || findValuesAt(document.root, place).length > 0
    );
}

/** Where the shape of a place is kept. */
interface ShapeHome {
    /** The last template on the way. Undefined for the shape of the root. */
    readonly template: Template | undefined;
    /** Way from the template or root to the place. */
    readonly place: Place;
}

function findShapeHome({ rootShape, templates }: Schema, place: Place): ShapeHome {
    let template: Template | undefined;
    let start = 0;
    for (const [index, step] of place.entries()) {
        const outerShape = findShape(template?.shape ?? rootShape, place.slice(start, index));
        const itemTemplate = step === EVERY_ITEM && findItemTemplate(templates, outerShape ?? EMPTY_SHAPE);
        if (itemTemplate) {
            template = itemTemplate;
            start = index + 1;
        }
    }
    return { template, place: place.slice(start) };
}

function findPlacedShape(schema: Schema, place: Place): Shape {
    const home = findShapeHome(schema, place);
    return findShape(home.template?.shape ?? schema.rootShape, home.place) ?? EMPTY_SHAPE;
}

function placeShape(document: JastriDocument, place: Place, shape: Shape): JastriDocument {
    const { schema } = document;
    if (findPlacedShape(schema, place) === shape) {
        return document;
    }
    const { template, place: innerPlace } = findShapeHome(schema, place);
    if (template === undefined) {
        return { ...document, schema: { ...schema, rootShape: replaceShape(schema.rootShape, innerPlace, shape) } };
    }
    const changed = { ...template, shape: replaceShape(template.shape, innerPlace, shape) };
    const templates = schema.templates.map((other) => (other === template ? changed : other));
    return { ...document, schema: { ...schema, templates } };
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
