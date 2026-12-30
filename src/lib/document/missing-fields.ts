import type { JastriDocument } from "./document";
import { addFields, findParent, findValue, removeEntry } from "./edits";
import { copyBlank } from "./template";
import type { BracketSpacing, EntrySpacing, Field, ObjectValue } from "./value";

/** A field of a template that an object does not have. */
export interface MissingField {
    readonly templateField: Field;
    /** Place in the object where the field belongs, in [0, number of fields]. */
    readonly index: number;
}

/** A field that was cleared out of its object, with what puts it back where it was. */
export interface ClearedField {
    /** The field with a blank value, which keeps its id. The comments of the field are in its spacing. */
    readonly field: Field;
    /** Id of the value in the field before it. Null for a first field. */
    readonly previousId: number | null;
    /** Spacing inside the brackets of its object. The spacing of the field fits as long as this stays. */
    readonly objectSpacing?: BracketSpacing;
}

/** Document after a field was cleared. */
export interface Clearing {
    readonly document: JastriDocument;
    readonly clearedField: ClearedField;
}

/**
 * Fields of a template that an object lacks.
 *
 * @param object - Object to look at, such as an item that follows the template.
 * @param templateObject - Object of the template that stands for it.
 * @returns Missing fields in template order. Each belongs after the field before it in the template and the extra fields
 * that follow that one, else before the next one that the object has, else at the end.
 */
export function findMissingFields(object: ObjectValue, templateObject: ObjectValue): MissingField[] {
    const places = new Map<string, number>();
    for (const [index, { key }] of object.fields.entries()) {
        places.set(key, index);
    }
    const templateKeys = new Set(templateObject.fields.map(({ key }) => key));
    const presentFields = templateObject.fields.filter(({ key }) => places.has(key));
    let index = places.get(presentFields.at(0)?.key ?? "") ?? object.fields.length;

    const missingFields: MissingField[] = [];
    const seenKeys = new Set(places.keys());
    for (const templateField of templateObject.fields) {
        const place = places.get(templateField.key);
        if (place !== undefined) {
            index = place + 1;
            while (index < object.fields.length && !templateKeys.has(object.fields[index].key)) {
                index += 1; // a renamed field is extra, and keeps its row where it is
            }
            continue;
        }
        if (!seenKeys.has(templateField.key)) {
            missingFields.push({ templateField, index });
            seenKeys.add(templateField.key); // a file may repeat a key
        }
    }
    return missingFields;
}

/**
 * Whether a field can leave its object when it is cleared, since the template still tells its key and its type.
 *
 * @param object - Object that holds the field.
 * @param templateObject - Object of the template that stands for it.
 * @param valueId - Id of the value in the field.
 * @returns False for an extra field, for a value of another kind than in the template, and for a repeated key.
 */
export function isRemembered(object: ObjectValue, templateObject: ObjectValue, valueId: number): boolean {
    const field = object.fields.find(({ value }) => value.id === valueId);
    const templateField = templateObject.fields.find(({ key }) => key === field?.key);
    if (field === undefined || templateField?.value.kind !== field.value.kind) {
        return false;
    }
    return object.fields.filter(({ key }) => key === field.key).length === 1;
}

/**
 * Document without a field that the user cleared. Its template remembers it.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @returns New document, and the field to put back once it is filled again. Null when no field holds the value.
 */
export function clearField(document: JastriDocument, valueId: number): Clearing | null {
    const object = findParent(document.root, valueId);
    if (object?.kind !== "object") {
        return null;
    }
    const index = object.fields.findIndex(({ value }) => value.id === valueId);
    const field = object.fields[index];
    const clearedField: ClearedField = {
        field: { ...field, value: { ...copyBlank(field.value), id: valueId } },
        previousId: index === 0 ? null : object.fields[index - 1].value.id,
        objectSpacing: object.spacing,
    };
    return { document: removeEntry(document, valueId), clearedField };
}

/**
 * Place that a cleared field had in its object.
 *
 * @param object - Object without the field.
 * @param clearedField - Field that was cleared.
 * @returns Place in [0, number of fields]. Undefined when the field before it is gone.
 */
export function findOldPlace(object: ObjectValue, { previousId }: ClearedField): number | undefined {
    if (previousId === null) {
        return 0;
    }
    const previousIndex = object.fields.findIndex(({ value }) => value.id === previousId);
    return previousIndex === -1 ? undefined : previousIndex + 1;
}

/**
 * Document with a missing field added to an object, at its place in the template. One that was cleared goes back to its
 * old place, with its comments.
 *
 * @param document - Document to edit.
 * @param objectId - Id of the object.
 * @param templateObject - Object of the template that stands for it.
 * @param field - Field to add. Its key is one of the template.
 * @param clearedField - The same field as it was cleared before. Undefined for one that was not.
 * @returns New document, or the same document when the object has the key already or the template does not.
 */
export function addMissingField(
    document: JastriDocument,
    objectId: number,
    templateObject: ObjectValue,
    field: Field,
    clearedField?: ClearedField,
): JastriDocument {
    const object = findValue(document.root, objectId);
    if (object?.kind !== "object") {
        return document;
    }
    const missingFields = findMissingFields(object, templateObject);
    const missingField = missingFields.find(({ templateField }) => templateField.key === field.key);
    if (missingField === undefined) {
        return document;
    }
    const { key, value } = field;
    if (clearedField === undefined) {
        return addFields(document, objectId, missingField.index, [{ key, value }]);
    }
    const index = findOldPlace(object, clearedField) ?? missingField.index;
    const spacing = findOldSpacing(object, clearedField, index);
    const { keySource } = clearedField.field;
    return addFields(document, objectId, index, [{ key, keySource, value, spacing }]);
}

// undefined where a new field gets better spacing, as in an object that has another layout by now
function findOldSpacing(
    object: ObjectValue,
    { field, objectSpacing }: ClearedField,
    index: number,
): EntrySpacing | undefined {
    const { spacing } = field;
    if (spacing === undefined || object.spacing !== objectSpacing) {
        return undefined;
    }
    const hasComment = Object.values(spacing).some((text: string) => text.trim() !== "");
    return index > 0 || hasComment ? spacing : undefined; // a first field trades spaces with the next one
}
