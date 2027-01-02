import type { FieldPath } from "../formula/field-path";
import type { JastriDocument } from "./document";
import { renameField } from "./edits";
import { buildRenamedSchema, renameFields } from "./renamed-schema";
import { findTemplateObject } from "./results";
import { findHomeValues, findOwnHome, findPlacedEntries, nameHome } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import type { JsonValue } from "./value";

/** Field that a formula names, with the same field everywhere else that shares its settings. */
export interface NamedField {
    readonly key: string;
    /** Ids of the values in the field: one in each item of a list, and in each copy of a template. At least one. */
    readonly valueIds: ReadonlySet<number>;
    /** Keys of the other fields in the objects that hold the field, and in the template. None is free for it. */
    readonly takenKeys: ReadonlySet<string>;
}

/**
 * Field that a part of a formula names.
 *
 * @param content - Values and settings.
 * @param formulaId - Id of the value in the field with the formula.
 * @param path - Steps up to the name. One item of a list stands for all its items, as they share their fields.
 * @returns Field. Undefined when the path ends at an item, and when it leads to no field.
 */
export function findNamedField(content: Content, formulaId: number, path: FieldPath): NamedField | undefined {
    const key = path.at(-1);
    const object = findPlacedEntries(content, new Set([formulaId])).at(0)?.container;
    if (object === undefined || typeof key !== "string") {
        return undefined;
    }
    const ids = new Set<number>();
    addFieldIds(
        object,
        path.filter((step) => typeof step === "string"),
        ids,
    );
    if (ids.size === 0) {
        return undefined;
    }
    const homes = new Map<string, ShapeHome>();
    for (const { home } of findPlacedEntries(content, ids)) {
        homes.set(nameHome(home), home);
    }
    const values = [...homes.values()].flatMap((home) => findHomeValues(content, home));
    const valueIds = new Set(values.map(({ id }) => id));
    return { key, valueIds, takenKeys: findTakenKeys(content, key, valueIds, homes.values()) };
}

/**
 * Document with a field renamed everywhere it is. Its settings go with it, and every formula that uses it gets the new
 * key. So does the template that the field belongs to.
 *
 * @param document - Document to edit.
 * @param field - Field from `findNamedField`, found in the same document.
 * @param newKey - New key. None of the taken ones.
 * @param isPage - Whether the document is the page of a template. Templates that it has copies of then stay, as the
 * copies in the data are not on the page.
 * @returns New document.
 */
export function renameNamedField(
    document: JastriDocument,
    { valueIds }: NamedField,
    newKey: string,
    isPage: boolean,
): JastriDocument {
    const [firstId] = valueIds;
    const isAlone = valueIds.size === 1 && findOwnHome(document, firstId)?.templateKey === undefined;
    if (isPage || isAlone) {
        return [...valueIds].reduce((current, id) => renameField(current, id, newKey), document);
    }
    const newKeys = new Map([...valueIds].map((id) => [id, newKey]));
    return { ...document, root: renameFields(document.root, newKeys), schema: buildRenamedSchema(document, newKeys) };
}

// a list on the way stands for all its items
function addFieldIds(value: JsonValue, keys: readonly string[], ids: Set<number>): void {
    if (value.kind === "list") {
        for (const item of value.items) {
            addFieldIds(item.value, keys, ids);
        }
        return;
    }
    if (value.kind !== "object") {
        return;
    }
    const [key, ...innerKeys] = keys;
    for (const field of value.fields) {
        if (field.key !== key) {
            continue;
        }
        if (innerKeys.length === 0) {
            ids.add(field.value.id);
        } else {
            addFieldIds(field.value, innerKeys, ids);
        }
    }
}

function findTakenKeys(
    content: Content,
    key: string,
    valueIds: ReadonlySet<number>,
    homes: Iterable<ShapeHome>,
): ReadonlySet<string> {
    const holders = findPlacedEntries(content, valueIds).map(({ container }) => container);
    for (const home of homes) {
        const templateObject = findTemplateObject(content.schema, { ...home, place: home.place.slice(0, -1) });
        if (templateObject !== undefined) {
            holders.push(templateObject);
        }
    }
    const takenKeys = new Set<string>();
    for (const holder of new Set(holders)) {
        for (const field of holder.kind === "object" ? holder.fields : []) {
            takenKeys.add(field.key);
        }
    }
    takenKeys.delete(key);
    return takenKeys;
}
