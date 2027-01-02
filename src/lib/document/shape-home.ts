import type { JastriDocument } from "./document";
import { fitsItemKind, resolveItemKind } from "./item-kind";
import type { Schema } from "./schema";
import { EMPTY_SHAPE, EVERY_ITEM, findShape, isEmptyShape, replaceShape } from "./shape";
import type { Place, Shape, TextType } from "./shape";
import { findItemTemplate, findOwnTemplate, resolveItemShape } from "./template";
import type { Entry, JsonValue, ListValue, ObjectValue, TextValue } from "./value";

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
    /** Value that the place starts from: the item of a mixed list, or the root. Undefined for a template. */
    readonly base?: JsonValue;
}

/** A text in the data, with the settings of its place. */
export interface PlacedText {
    readonly value: TextValue;
    readonly shape: Shape;
}

/** A field or item, with its place in the document. */
export interface PlacedEntry {
    readonly entry: Entry;
    /** Object or list that holds it. */
    readonly container: ObjectValue | ListValue;
    /** Place in the object or list, from 0. */
    readonly index: number;
    /** Home of its place. */
    readonly home: ShapeHome;
    /** Home of the settings of the object or list. */
    readonly containerHome: ShapeHome;
}

/** An item with settings of its own. */
export interface MixedItem {
    readonly id: number;
    readonly listId: number;
    /** Shape that the items of the list share, for an item that got none of its own yet. */
    readonly sharedShape: Shape;
}

/**
 * Home of the settings of a value. For one that follows a template, this is the template.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Home, undefined for an unknown id.
 */
export function findShapeHome(content: Content, id: number): ShapeHome | undefined {
    const path = findPath(content.root, id);
    const home = findOwnHome(content, id);
    if (path === undefined || home === undefined) {
        return undefined;
    }
    return findContentHome(content.schema, home, path.at(-1)?.entry.value ?? content.root);
}

/**
 * Home of the shape at the place of a value, which holds the link of a value that follows a template on its own.
 * For any other value, it is the home of its settings.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Home, undefined for an unknown id.
 */
export function findOwnHome({ root, schema }: Content, id: number): ShapeHome | undefined {
    const path = findPath(root, id);
    if (path === undefined) {
        return undefined;
    }
    let home: ShapeHome = { place: [], base: root };
    for (const { container, entry } of path) {
        home = buildEntryHomes(schema, findContentHome(schema, home, container), container)(entry);
    }
    return home;
}

/**
 * Fields and items that hold some values, found in one pass.
 *
 * @param content - Values and settings.
 * @param ids - Ids of the values.
 * @returns Entries in file order. None for the root and for an unknown id.
 */
export function findPlacedEntries({ root, schema }: Content, ids: ReadonlySet<number>): readonly PlacedEntry[] {
    const holderIds = new Set<number>();
    addHolderIds(root, ids, holderIds);
    const placedEntries: PlacedEntry[] = [];
    addPlacedEntries(root, { place: [], base: root }, schema, ids, holderIds, placedEntries);
    return placedEntries;
}

// every object and list on the way to one of the values. Tells whether the value holds any
function addHolderIds(value: JsonValue, ids: ReadonlySet<number>, holderIds: Set<number>): boolean {
    if (value.kind !== "object" && value.kind !== "list") {
        return false;
    }
    let isHolder = false;
    for (const entry of value.kind === "object" ? value.fields : value.items) {
        const isInside = addHolderIds(entry.value, ids, holderIds);
        isHolder = isHolder || isInside || ids.has(entry.value.id);
    }
    if (isHolder) {
        holderIds.add(value.id);
    }
    return isHolder;
}

function addPlacedEntries(
    value: JsonValue,
    home: ShapeHome,
    schema: Schema,
    ids: ReadonlySet<number>,
    holderIds: ReadonlySet<number>,
    placedEntries: PlacedEntry[],
): void {
    if ((value.kind !== "object" && value.kind !== "list") || !holderIds.has(value.id)) {
        return;
    }
    const containerHome = findContentHome(schema, home, value);
    const findHome = buildEntryHomes(schema, containerHome, value);
    const entries: readonly Entry[] = value.kind === "object" ? value.fields : value.items;
    for (const [index, entry] of entries.entries()) {
        const isWanted = ids.has(entry.value.id);
        if (!isWanted && !holderIds.has(entry.value.id)) {
            continue;
        }
        const entryHome = findHome(entry);
        if (isWanted) {
            placedEntries.push({ entry, container: value, index, home: entryHome, containerHome });
        }
        addPlacedEntries(entry.value, entryHome, schema, ids, holderIds, placedEntries);
    }
}

/**
 * Lookup for the homes of the fields or items of one object or list.
 *
 * @param schema - Schema of the document.
 * @param contentHome - Home of the settings inside the object or list.
 * @param container - Object or list that holds the entries.
 * @returns Function that gives the home of the place of an entry.
 */
export function buildEntryHomes(
    schema: Schema,
    contentHome: ShapeHome,
    container: ObjectValue | ListValue,
): (entry: Entry) => ShapeHome {
    const listShape = container.kind === "list" ? readHomeShape(schema, contentHome) : EMPTY_SHAPE;
    const template = findItemTemplate(schema.templates, listShape);
    const isMixed = container.kind === "list" && resolveItemKind(container, listShape, schema.templates) === "mixed";
    return (entry) => {
        if ("key" in entry) {
            return addStep(contentHome, entry.key);
        }
        if (template !== undefined) {
            return { templateKey: template.key, place: [] };
        }
        if (!isMixed) {
            return addStep(contentHome, EVERY_ITEM);
        }
        const mixedItem = { id: entry.value.id, listId: container.id, sharedShape: listShape.items ?? EMPTY_SHAPE };
        return { mixedItem, place: [], base: entry.value };
    };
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
    if (readHomeShape(document.schema, home) === shape) {
        return document;
    }
    const { mixedItem } = home;
    const { schema, ...others } = mixedItem === undefined ? document : makeMixedList(document, mixedItem.listId);
    return { ...others, schema: replaceHomeShape(schema, home, shape) };
}

/**
 * Schema with the shape at a home replaced. Use `writeHomeShape` where a list must become a mixed list with it.
 *
 * @param schema - Schema to change.
 * @param home - Home of the shape.
 * @param shape - Shape to put there.
 * @returns New schema.
 */
export function replaceHomeShape(schema: Schema, { templateKey, mixedItem, place }: ShapeHome, shape: Shape): Schema {
    if (mixedItem !== undefined) {
        const itemShapes = new Map(schema.itemShapes);
        const itemShape = replaceShape(itemShapes.get(mixedItem.id) ?? EMPTY_SHAPE, place, shape);
        itemShapes.set(mixedItem.id, itemShape);
        if (isEmptyShape(itemShape)) {
            itemShapes.delete(mixedItem.id);
        }
        return { ...schema, itemShapes };
    }
    if (templateKey === undefined) {
        return { ...schema, rootShape: replaceShape(schema.rootShape, place, shape) };
    }
    const templates = schema.templates.map((template) => {
        if (template.key !== templateKey) {
            return template;
        }
        return { ...template, shape: replaceShape(template.shape, place, shape) };
    });
    return { ...schema, templates };
}

/**
 * Document with a list turned into a mixed list, and with it the lists that share its settings.
 * Every item of the old type gets its own copy of the settings that they shared, or follows their template on its own.
 * No value changes.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @returns New document, or the same document when the list is one already or is not there.
 */
export function makeMixedList(document: JastriDocument, listId: number): JastriDocument {
    const home = findShapeHome(document, listId);
    if (home === undefined) {
        return document;
    }
    const listShape = readHomeShape(document.schema, home);
    const { itemKind, itemTemplateKey, items } = listShape;
    if (itemKind === "mixed" && itemTemplateKey === undefined && items === undefined) {
        return document;
    }
    const template = findItemTemplate(document.schema.templates, listShape);
    const itemShape = template === undefined ? (items ?? EMPTY_SHAPE) : { templateKey: template.key };
    const itemShapes = new Map(document.schema.itemShapes);
    if (!isEmptyShape(itemShape)) {
        for (const { id, kind } of findHomeValues(document, getItemsHome(home))) {
            const isFitting = template === undefined ? fitsItemKind(kind, itemKind) : kind === template.value.kind;
            if (isFitting) {
                itemShapes.set(id, itemShapes.get(id) ?? itemShape);
            }
        }
    }
    const withItemShapes = { ...document, schema: { ...document.schema, itemShapes } };
    return writeHomeShape(withItemShapes, home, {
        ...listShape,
        itemKind: "mixed",
        itemTemplateKey: undefined,
        items: undefined,
    });
}

/**
 * Name of a home. Values that share their settings have homes with the same one.
 *
 * @param home - Home to name.
 * @returns Text that no other home has.
 */
export function nameHome({ templateKey, mixedItem, place }: ShapeHome): string {
    // no key is a number, so an item never has the name of a field
    return JSON.stringify([templateKey, mixedItem?.id, place.map((step) => (step === EVERY_ITEM ? 0 : step))]);
}

/**
 * Whether other values may share the settings kept at a home.
 *
 * @param home - Home to look at.
 * @returns True for a template and for a place inside a list of one type.
 */
export function isSharedHome({ templateKey, place }: ShapeHome): boolean {
    return templateKey !== undefined || place.includes(EVERY_ITEM);
}

/**
 * Values that share the settings kept at a home. For a template, those of everything that follows it.
 *
 * @param content - Values and settings.
 * @param home - Home of the settings. Its base must be from the same content.
 * @returns Values, in file order unless a template holds values that follow it too.
 */
export function findHomeValues({ root, schema }: Content, { templateKey, base, place }: ShapeHome): JsonValue[] {
    if (templateKey === undefined) {
        return findValuesAt(base ?? root, place);
    }
    const items: JsonValue[] = [];
    addTemplateItems(root, schema.rootShape, schema, templateKey, items);
    return items.flatMap((item) => findValuesAt(item, place));
}

/**
 * Home of the settings that the items of a list share. For a list that follows a template, it only tells the items.
 *
 * @param listHome - Home of the settings of the list.
 * @returns Home one step further in.
 */
export function getItemsHome(listHome: ShapeHome): ShapeHome {
    return addStep(listHome, EVERY_ITEM);
}

/**
 * Texts of one text type in a value, at any depth.
 *
 * @param value - Value to look in. It may also be the one of a template.
 * @param home - Home of the place of the value.
 * @param schema - Schema of the document.
 * @param textType - Text type to look for.
 * @returns Texts, in file order.
 */
export function findTextsOfType(
    value: JsonValue,
    home: ShapeHome,
    schema: Schema,
    textType: TextType,
): readonly PlacedText[] {
    const texts: PlacedText[] = [];
    addTextsOfType(value, home, schema, textType, texts);
    return texts;
}

function addTextsOfType(
    value: JsonValue,
    home: ShapeHome,
    schema: Schema,
    textType: TextType,
    texts: PlacedText[],
): void {
    if (value.kind === "text") {
        const shape = readHomeShape(schema, home);
        if (shape.textType === textType) {
            texts.push({ value, shape });
        }
        return;
    }
    if (value.kind !== "object" && value.kind !== "list") {
        return;
    }
    const findHome = buildEntryHomes(schema, findContentHome(schema, home, value), value);
    for (const entry of value.kind === "object" ? value.fields : value.items) {
        addTextsOfType(entry.value, findHome(entry), schema, textType, texts);
    }
}

function addTemplateItems(
    value: JsonValue,
    shape: Shape,
    schema: Schema,
    templateKey: string,
    foundItems: JsonValue[],
): void {
    const template = findOwnTemplate(schema.templates, shape, value);
    if (template !== undefined) {
        if (template.key === templateKey) {
            foundItems.push(value);
        }
        addTemplateItems(value, { ...template.shape, templateKey: undefined }, schema, templateKey, foundItems);
        return;
    }
    if (value.kind === "object") {
        for (const field of value.fields) {
            const fieldShape = shape.fields?.get(field.key) ?? EMPTY_SHAPE;
            addTemplateItems(field.value, fieldShape, schema, templateKey, foundItems);
        }
        return;
    }
    if (value.kind !== "list") {
        return;
    }
    const isFollowing = findItemTemplate(schema.templates, shape)?.key === templateKey;
    const itemShape = resolveItemShape(schema.templates, shape);
    for (const item of value.items) {
        if (isFollowing) {
            foundItems.push(item.value);
        }
        addTemplateItems(
            item.value,
            schema.itemShapes.get(item.value.id) ?? itemShape,
            schema,
            templateKey,
            foundItems,
        );
    }
}

// several inside a list, or when a file repeats a key
function findValuesAt(value: JsonValue, place: Place): JsonValue[] {
    if (place.length === 0) {
        return [value];
    }
    const [step, ...innerPlace] = place;
    if (step === EVERY_ITEM) {
        const items = value.kind === "list" ? value.items : [];
        return items.flatMap((item) => findValuesAt(item.value, innerPlace));
    }
    const fields = value.kind === "object" ? value.fields.filter(({ key }) => key === step) : [];
    return fields.flatMap((field) => findValuesAt(field.value, innerPlace));
}

/**
 * Home of the settings inside a value. For one that follows a template on its own, this is the template.
 *
 * @param schema - Schema of the document.
 * @param home - Home of the place of the value.
 * @param value - Value at the place.
 * @returns Home of the template, else the same home.
 */
export function findContentHome(schema: Schema, home: ShapeHome, value: JsonValue): ShapeHome {
    const template = findOwnTemplate(schema.templates, readHomeShape(schema, home), value);
    return template === undefined ? home : { templateKey: template.key, place: [] };
}

function addStep(home: ShapeHome, step: string | typeof EVERY_ITEM): ShapeHome {
    return { ...home, place: [...home.place, step] };
}

/** One object or list on the way to a value, and the entry that leads on. */
interface PathStep {
    readonly container: ObjectValue | ListValue;
    readonly entry: Entry;
}

// undefined for an unknown id
function findPath(value: JsonValue, id: number): readonly PathStep[] | undefined {
    if (value.id === id) {
        return [];
    }
    if (value.kind !== "object" && value.kind !== "list") {
        return undefined;
    }
    const entries: readonly Entry[] = value.kind === "object" ? value.fields : value.items;
    for (const entry of entries) {
        const innerPath = findPath(entry.value, id);
        if (innerPath !== undefined) {
            return [{ container: value, entry }, ...innerPath];
        }
    }
    return undefined;
}
