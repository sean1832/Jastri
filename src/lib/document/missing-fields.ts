import type { JastriDocument } from "./document";
import { addField, findValue } from "./edits";
import type { Field, ObjectValue } from "./value";

/** A field of a template that an object does not have. */
export interface MissingField {
    readonly templateField: Field;
    /** Place in the object where the field belongs, in [0, number of fields]. */
    readonly index: number;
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
 * Document with a missing field added to an object, at its place in the template.
 *
 * @param document - Document to edit.
 * @param objectId - Id of the object.
 * @param templateObject - Object of the template that stands for it.
 * @param field - Field to add. Its key is one of the template.
 * @returns New document, or the same document when the object has the key already or the template does not.
 */
export function addMissingField(
    document: JastriDocument,
    objectId: number,
    templateObject: ObjectValue,
    field: Field,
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
    return addField(document, objectId, missingField.index, field.key, field.value);
}
