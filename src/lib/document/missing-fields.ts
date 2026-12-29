import type { JastriDocument } from "./document";
import { addField, findValue } from "./edits";
import type { Field, GroupValue } from "./value";

/** A field of a template that a group does not have. */
export interface MissingField {
    readonly templateField: Field;
    /** Place in the group where the field belongs, in [0, number of fields]. */
    readonly index: number;
}

/**
 * Fields of a template that a group lacks.
 *
 * @param group - Group to look at, such as an item that follows the template.
 * @param templateGroup - Group of the template that stands for it.
 * @returns Missing fields in template order. Each belongs after the field before it in the template and the extra fields
 * that follow that one, else before the next one that the group has, else at the end.
 */
export function findMissingFields(group: GroupValue, templateGroup: GroupValue): MissingField[] {
    const places = new Map<string, number>();
    for (const [index, { key }] of group.fields.entries()) {
        places.set(key, index);
    }
    const templateKeys = new Set(templateGroup.fields.map(({ key }) => key));
    const presentFields = templateGroup.fields.filter(({ key }) => places.has(key));
    let index = places.get(presentFields.at(0)?.key ?? "") ?? group.fields.length;

    const missingFields: MissingField[] = [];
    const seenKeys = new Set(places.keys());
    for (const templateField of templateGroup.fields) {
        const place = places.get(templateField.key);
        if (place !== undefined) {
            index = place + 1;
            while (index < group.fields.length && !templateKeys.has(group.fields[index].key)) {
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
 * Document with a missing field added to a group, at its place in the template.
 *
 * @param document - Document to edit.
 * @param groupId - Id of the group.
 * @param templateGroup - Group of the template that stands for it.
 * @param field - Field to add. Its key is one of the template.
 * @returns New document, or the same document when the group has the key already or the template does not.
 */
export function addMissingField(
    document: JastriDocument,
    groupId: number,
    templateGroup: GroupValue,
    field: Field,
): JastriDocument {
    const group = findValue(document.root, groupId);
    if (group?.kind !== "group") {
        return document;
    }
    const missingFields = findMissingFields(group, templateGroup);
    const missingField = missingFields.find(({ templateField }) => templateField.key === field.key);
    if (missingField === undefined) {
        return document;
    }
    return addField(document, groupId, missingField.index, field.key, field.value);
}
