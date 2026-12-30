import type { Schema } from "./schema";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { buildEntryHomes, findContentHome } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { isPrimitive } from "./value";
import type { Entry, JsonValue } from "./value";

/** The fields and items at one place in the data. Values that share their settings are at the same place. */
interface DataPlace {
    /** Fields by the key from before the rename. */
    readonly fields: Map<string, FieldPlace>;
    items?: DataPlace;
}

interface FieldPlace extends DataPlace {
    /** Keys after the rename. Several when only some of the fields got a new one. */
    readonly newKeys: Set<string>;
}

/** Places that settings start from. */
interface PlaceRoots {
    /** Places inside the items of mixed lists, by id of the item. */
    readonly items: Map<number, DataPlace>;
    readonly schema: Schema;
}

/**
 * Schema with the settings of renamed fields moved to their new keys, in one pass over the data.
 * When only some of the fields that share settings are renamed, both keys have them. Settings that fields with the new
 * key had before stay as they are, and so do those of templates.
 *
 * @param content - Values and settings from before the rename.
 * @param newKeys - New keys, by the id of the value in the field.
 * @returns New schema.
 */
export function moveRenamedShapes({ root, schema }: Content, newKeys: ReadonlyMap<number, string>): Schema {
    const rootPlace: DataPlace = { fields: new Map() };
    const roots: PlaceRoots = { items: new Map(), schema };
    addPlaces(root, { place: [], base: root }, rootPlace, newKeys, roots);

    const itemShapes = new Map<number, Shape>();
    for (const [id, shape] of schema.itemShapes) {
        itemShapes.set(id, moveKeys(shape, roots.items.get(id)));
    }
    return { ...schema, rootShape: moveKeys(schema.rootShape, rootPlace), itemShapes };
}

// `home` and `place` belong to the value itself
function addPlaces(
    value: JsonValue,
    home: ShapeHome,
    place: DataPlace,
    newKeys: ReadonlyMap<number, string>,
    roots: PlaceRoots,
): void {
    if (isPrimitive(value)) {
        return;
    }
    const contentHome = findContentHome(roots.schema, home, value);
    // what is inside a copy has its settings in the template, which stay. The place collected for it is not used
    const contentPlace = contentHome === home ? place : { fields: new Map<string, FieldPlace>() };
    const findEntryHome = buildEntryHomes(roots.schema, contentHome, value);
    const entries: readonly Entry[] = value.kind === "group" ? value.fields : value.items;
    for (const entry of entries) {
        const entryHome = findEntryHome(entry);
        const entryPlace = resolveEntryPlace(entry, entryHome, contentPlace, roots);
        if ("key" in entry) {
            contentPlace.fields.get(entry.key)?.newKeys.add(newKeys.get(entry.value.id) ?? entry.key);
        }
        addPlaces(entry.value, entryHome, entryPlace, newKeys, roots);
    }
}

function resolveEntryPlace(entry: Entry, home: ShapeHome, container: DataPlace, roots: PlaceRoots): DataPlace {
    if ("key" in entry) {
        const field = container.fields.get(entry.key) ?? { fields: new Map<string, FieldPlace>(), newKeys: new Set() };
        container.fields.set(entry.key, field);
        return field;
    }
    if (home.templateKey !== undefined && home.place.length === 0) {
        return { fields: new Map() }; // a copy, see above
    }
    const { id } = entry.value;
    if (home.mixedItem !== undefined && roots.schema.itemShapes.has(id)) {
        const item = { fields: new Map<string, FieldPlace>() };
        roots.items.set(id, item);
        return item;
    }
    container.items ??= { fields: new Map() }; // an item of a mixed list may still use what its list shares
    return container.items;
}

function moveKeys(shape: Shape, place: DataPlace | undefined): Shape {
    if (place === undefined) {
        return shape; // nothing in the data uses it
    }
    const items = shape.items && moveKeys(shape.items, place.items);
    if (shape.fields === undefined) {
        return { ...shape, items };
    }
    const { fields: oldShapes } = shape;
    const isStaying = (key: string): boolean => place.fields.get(key)?.newKeys.has(key) ?? oldShapes.has(key);
    const newShapes = new Map<string, Shape>();
    for (const [oldKey, fieldShape] of oldShapes) {
        const field = place.fields.get(oldKey);
        const movedShape = moveKeys(fieldShape, field);
        for (const newKey of field?.newKeys ?? [oldKey]) {
            const isTaken = newKey !== oldKey && isStaying(newKey);
            if (!isTaken && !newShapes.has(newKey)) {
                newShapes.set(newKey, movedShape);
            }
        }
    }
    return { ...shape, items, fields: newShapes };
}
