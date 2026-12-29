import type { JastriDocument } from "./document";
import { resolveItemKind } from "./item-kind";
import type { Schema } from "./schema";
import { EMPTY_SHAPE, EVERY_ITEM, findShape, isEmptyShape, replaceShape } from "./shape";
import type { Place, Shape } from "./shape";
import { findItemTemplate } from "./template";
import type { Entry, GroupValue, JsonValue, ListValue } from "./value";

/** Values and settings of a document, without the text around them. */
export type Content = Pick<JastriDocument, "root" | "schema">;

/** Where the settings of a value are kept, and which values share them. */
export interface ShapeHome {
    /** Key of the template that holds the settings. Undefined for an item of a mixed list and for the root shape. */
    readonly templateKey?: string;
    /** Item of a mixed list that holds the settings. Undefined for a template and for the root shape. */
    readonly mixedItem?: MixedItem;
    /** Way from the template, the item, or the root shape to the place. */
    readonly place: Place;
    /** Value around all values that share the settings: the item of a mixed list, or the root. */
    readonly base: JsonValue;
    /** Way from the base to the values. */
    readonly basePlace: Place;
}

/** An item with settings of its own. */
export interface MixedItem {
    readonly id: number;
    readonly listId: number;
    /** Shape that the items of the list share, for an item that got none of its own yet. */
    readonly sharedShape: Shape;
}

/**
 * Home of the settings of a value.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Home, undefined for an unknown id.
 */
export function findShapeHome({ root, schema }: Content, id: number): ShapeHome | undefined {
    const path = findPath(root, id);
    if (path === undefined) {
        return undefined;
    }
    let home: ShapeHome = { place: [], base: root, basePlace: [] };
    for (const { container, entry } of path) {
        if ("key" in entry) {
            home = addStep(home, entry.key);
            continue;
        }
        if (container.kind !== "list") {
            continue; // only a list holds an entry without a key
        }
        const listShape = readHomeShape(schema, home);
        const template = findItemTemplate(schema.templates, listShape);
        if (template !== undefined) {
            home = { ...addStep(home, EVERY_ITEM), templateKey: template.key, mixedItem: undefined, place: [] };
            continue;
        }
        if (resolveItemKind(container, listShape) !== "mixed") {
            home = addStep(home, EVERY_ITEM);
            continue;
        }
        const mixedItem = { id: entry.value.id, listId: container.id, sharedShape: listShape.items ?? EMPTY_SHAPE };
        home = { mixedItem, place: [], base: entry.value, basePlace: [] };
    }
    return home;
}

/**
 * Shape kept at a home.
 *
 * @param schema - Schema of the document.
 * @param home - Home to read.
 * @returns Shape, empty without settings.
 */
export function readHomeShape(schema: Schema, { templateKey, mixedItem, place }: ShapeHome): Shape {
    if (mixedItem !== undefined) {
        const itemShape = schema.itemShapes.get(mixedItem.id) ?? mixedItem.sharedShape;
        return findShape(itemShape, place) ?? EMPTY_SHAPE;
    }
    const template = schema.templates.find(({ key }) => key === templateKey);
    return findShape(template?.shape ?? schema.rootShape, place) ?? EMPTY_SHAPE;
}

/**
 * Document with the shape at a home replaced. A mixed list that only its items told apart keeps that from now on.
 *
 * @param document - Document to edit.
 * @param home - Home of the shape.
 * @param shape - Shape to put there.
 * @returns New document, or the same document when the home holds the shape already.
 */
export function writeHomeShape(document: JastriDocument, home: ShapeHome, shape: Shape): JastriDocument {
    const { schema } = document;
    const { templateKey, mixedItem, place } = home;
    if (readHomeShape(schema, home) === shape) {
        return document;
    }
    if (mixedItem !== undefined) {
        const mixed = makeMixedList(document, mixedItem.listId);
        const itemShapes = new Map(mixed.schema.itemShapes);
        const itemShape = replaceShape(itemShapes.get(mixedItem.id) ?? EMPTY_SHAPE, place, shape);
        itemShapes.set(mixedItem.id, itemShape);
        if (isEmptyShape(itemShape)) {
            itemShapes.delete(mixedItem.id);
        }
        return { ...mixed, schema: { ...mixed.schema, itemShapes } };
    }
    if (templateKey === undefined) {
        return { ...document, schema: { ...schema, rootShape: replaceShape(schema.rootShape, place, shape) } };
    }
    const templates = schema.templates.map((template) => {
        if (template.key !== templateKey) {
            return template;
        }
        return { ...template, shape: replaceShape(template.shape, place, shape) };
    });
    return { ...document, schema: { ...schema, templates } };
}

/**
 * Document with a list turned into a mixed list, and with it the lists that share its settings.
 * Every item gets its own copy of the settings that they shared. No value changes.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @returns New document, or the same document when the list is one already, follows a template, or is not there.
 */
export function makeMixedList(document: JastriDocument, listId: number): JastriDocument {
    const home = findShapeHome(document, listId);
    if (home === undefined) {
        return document;
    }
    const listShape = readHomeShape(document.schema, home);
    const isMixed = listShape.itemKind === "mixed" && listShape.items === undefined;
    if (isMixed || findItemTemplate(document.schema.templates, listShape) !== undefined) {
        return document;
    }
    const itemShapes = new Map(document.schema.itemShapes);
    if (listShape.items !== undefined) {
        for (const { id } of findValuesAt(home.base, [...home.basePlace, EVERY_ITEM])) {
            itemShapes.set(id, itemShapes.get(id) ?? listShape.items);
        }
    }
    const withItemShapes = { ...document, schema: { ...document.schema, itemShapes } };
    return writeHomeShape(withItemShapes, home, { ...listShape, itemKind: "mixed", items: undefined });
}

/**
 * Whether other values may share the settings kept at a home.
 *
 * @param home - Home to look at.
 * @returns True for a template and for a place inside a list of one type.
 */
export function isSharedHome({ templateKey, basePlace }: ShapeHome): boolean {
    return templateKey !== undefined || basePlace.includes(EVERY_ITEM);
}

/**
 * Values at a place. Several inside a list, or when a file repeats a key.
 *
 * @param value - Value to start from.
 * @param place - Way from the value.
 * @returns Values in file order.
 */
export function findValuesAt(value: JsonValue, place: Place): readonly JsonValue[] {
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

function addStep(home: ShapeHome, step: string | typeof EVERY_ITEM): ShapeHome {
    return { ...home, place: [...home.place, step], basePlace: [...home.basePlace, step] };
}

/** One group or list on the way to a value, and the entry that leads on. */
interface PathStep {
    readonly container: GroupValue | ListValue;
    readonly entry: Entry;
}

// undefined for an unknown id
function findPath(value: JsonValue, id: number): readonly PathStep[] | undefined {
    if (value.id === id) {
        return [];
    }
    if (value.kind !== "group" && value.kind !== "list") {
        return undefined;
    }
    const entries: readonly Entry[] = value.kind === "group" ? value.fields : value.items;
    for (const entry of entries) {
        const innerPath = findPath(entry.value, id);
        if (innerPath !== undefined) {
            return [{ container: value, entry }, ...innerPath];
        }
    }
    return undefined;
}
