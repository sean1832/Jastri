import { findRenamedFormulas, renameSchemaFormulas } from "./formula-renames";
import type { Schema } from "./schema";
import type { Shape } from "./shape";
import { buildEntryHomes, findContentHome } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import type { Template } from "./template";
import { isPrimitive } from "./value";
import type { Field, Item, JsonValue, ObjectValue } from "./value";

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
    /** Places inside the copies of templates, by key of the template. */
    readonly templates: Map<string, DataPlace>;
    readonly schema: Schema;
}

type FindNewKey = (field: Field, place: FieldPlace, object: ObjectValue) => string;

/**
 * Schema after fields of the data are renamed, made in one pass over the data. Settings move to the new keys.
 * When only some of the fields that share settings are renamed, both keys have them. Settings that fields with the new
 * key had before stay as they are. A formula gets the new key of a field once no object that shares it has the old one.
 * A field of a template is renamed too once every copy that had it has the new key.
 *
 * @param content - Values and settings from before the rename.
 * @param newKeys - New keys, by the id of the value in the field.
 * @returns New schema.
 */
export function buildRenamedSchema({ root, schema }: Content, newKeys: ReadonlyMap<number, string>): Schema {
    const rootPlace: DataPlace = { fields: new Map() };
    const roots: PlaceRoots = { items: new Map(), templates: new Map(), schema };
    const findDataKey: FindNewKey = ({ key, value }) => newKeys.get(value.id) ?? key;
    addPlaces(root, { place: [], base: root }, rootPlace, findDataKey, roots);

    // after the data, since the copies decide. The template uses its settings too
    const templateKeys = new Map<number, string>();
    const findTemplateKey: FindNewKey = (field, place, object) => {
        const newKey = resolveTemplateKey(field, place, object, templateKeys);
        templateKeys.set(field.value.id, newKey);
        return newKey;
    };
    for (const { key, value } of schema.templates) {
        addPlaces(value, { templateKey: key, place: [] }, findTemplatePlace(key, roots), findTemplateKey, roots);
    }
    // while the settings still have their old places
    const allNewKeys = new Map([...templateKeys, ...newKeys]);
    const withFormulas = renameSchemaFormulas(schema, findRenamedFormulas({ root, schema }, allNewKeys, false));
    const templates = withFormulas.templates.map((template): Template => {
        const shape = moveKeys(template.shape, roots.templates.get(template.key));
        return { ...template, value: renameFields(template.value, templateKeys), shape };
    });

    const itemShapes = new Map<number, Shape>();
    for (const [id, shape] of withFormulas.itemShapes) {
        itemShapes.set(id, moveKeys(shape, roots.items.get(id)));
    }
    return { ...schema, rootShape: moveKeys(withFormulas.rootShape, rootPlace), templates, itemShapes };
}

// the old key while a copy still has it, when no copy has the field, and when the template has the new key already
function resolveTemplateKey(
    { key }: Field,
    { newKeys }: FieldPlace,
    object: ObjectValue,
    templateKeys: ReadonlyMap<number, string>,
): string {
    const [newKey] = newKeys;
    if (newKeys.size !== 1 || newKey === key) {
        return key;
    }
    const isTaken = object.fields.some((other) => other.key === newKey || templateKeys.get(other.value.id) === newKey);
    return isTaken ? key : newKey;
}

/**
 * Value with new keys for the fields in it. No setting changes.
 *
 * @param value - Value to look in, such as the root.
 * @param newKeys - New keys, by the id of the value in the field.
 * @returns New value. It shares every part without a new key.
 */
export function renameFields<V extends JsonValue>(value: V, newKeys: ReadonlyMap<number, string>): V;
export function renameFields(value: JsonValue, newKeys: ReadonlyMap<number, string>): JsonValue {
    if (isPrimitive(value)) {
        return value;
    }
    if (value.kind === "list") {
        const items = value.items.map((item): Item => {
            const itemValue = renameFields(item.value, newKeys);
            return itemValue === item.value ? item : { ...item, value: itemValue };
        });
        return items.every((item, index) => item === value.items[index]) ? value : { ...value, items };
    }
    const fields = value.fields.map((field): Field => {
        const fieldValue = renameFields(field.value, newKeys);
        const key = newKeys.get(field.value.id) ?? field.key;
        if (key === field.key) {
            return fieldValue === field.value ? field : { ...field, value: fieldValue };
        }
        return { ...field, key, keySource: undefined, value: fieldValue };
    });
    return fields.every((field, index) => field === value.fields[index]) ? value : { ...value, fields };
}

// `home` and `place` belong to the value itself
function addPlaces(
    value: JsonValue,
    home: ShapeHome,
    place: DataPlace,
    findNewKey: FindNewKey,
    roots: PlaceRoots,
): void {
    if (isPrimitive(value)) {
        return;
    }
    const contentHome = findContentHome(roots.schema, home, value);
    // a copy that follows a template on its own has its settings there
    const isCopy = contentHome !== home && contentHome.templateKey !== undefined;
    const contentPlace = isCopy ? findTemplatePlace(contentHome.templateKey, roots) : place;
    const findEntryHome = buildEntryHomes(roots.schema, contentHome, value);
    if (value.kind === "list") {
        for (const item of value.items) {
            const itemHome = findEntryHome(item);
            addPlaces(item.value, itemHome, findItemPlace(item, itemHome, contentPlace, roots), findNewKey, roots);
        }
        return;
    }
    for (const field of value.fields) {
        const fieldPlace = contentPlace.fields.get(field.key) ?? { fields: new Map(), newKeys: new Set() };
        contentPlace.fields.set(field.key, fieldPlace);
        fieldPlace.newKeys.add(findNewKey(field, fieldPlace, value));
        addPlaces(field.value, findEntryHome(field), fieldPlace, findNewKey, roots);
    }
}

function findTemplatePlace(templateKey: string, { templates }: PlaceRoots): DataPlace {
    const place = templates.get(templateKey) ?? { fields: new Map() };
    templates.set(templateKey, place);
    return place;
}

function findItemPlace(item: Item, home: ShapeHome, list: DataPlace, roots: PlaceRoots): DataPlace {
    if (home.templateKey !== undefined && home.place.length === 0) {
        return findTemplatePlace(home.templateKey, roots); // the whole list follows it
    }
    const { id } = item.value;
    if (home.mixedItem !== undefined && roots.schema.itemShapes.has(id)) {
        const itemPlace: DataPlace = { fields: new Map() };
        roots.items.set(id, itemPlace);
        return itemPlace;
    }
    list.items ??= { fields: new Map() }; // an item of a mixed list may still use what its list shares
    return list.items;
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
