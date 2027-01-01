import { findDefaultValue, findTemplateField } from "../document/copy-fields";
import type { JastriDocument } from "../document/document";
import { findParent, findValue, replaceValue, resolveShape } from "../document/edits";
import { clearField } from "../document/missing-fields";
import type { Clearing } from "../document/missing-fields";
import type { Content } from "../document/shape-home";
import { getFieldType, isCleared } from "./field-types";

/**
 * Whether a template remembers a field, so that the field can leave the file while it is blank.
 *
 * @param content - Values and settings on screen.
 * @param valueId - Id of the value in the field.
 * @param pageKey - Key of the template that the content is the page of. Undefined for the data.
 * @returns False for a field of the template itself, for a value of another type than in the template, and for a
 * repeated key. True for a null where the template has a number, as that is a cleared number.
 */
export function isRememberedField(content: Content, valueId: number, pageKey?: string): boolean {
    const field = findTemplateField(content, valueId, pageKey);
    const defaultValue = field && findDefaultValue(content.schema.templates, field);
    const value = findValue(content.root, valueId);
    const object = findParent(content.root, valueId);
    if (defaultValue === undefined || defaultValue.id === valueId || value === undefined || object?.kind !== "object") {
        return false;
    }
    const isClearedNumber = value.kind === "null" && defaultValue.kind === "number";
    if (value.kind !== defaultValue.kind && !isClearedNumber) {
        return false;
    }
    const key = field?.keys.at(-1);
    return object.fields.filter((other) => other.key === key).length === 1;
}

/**
 * Document without a field that the user left blank, when its template remembers it.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param pageKey - Key of the template that the document is the page of. Undefined for the data.
 * @returns New document, and the field to put back once it is filled again. Null when the field stays.
 */
export function leaveOutBlankField(document: JastriDocument, valueId: number, pageKey?: string): Clearing | null {
    const value = findValue(document.root, valueId);
    if (value === undefined || !isCleared(value, getFieldType(value, resolveShape(document, valueId)))) {
        return null;
    }
    if (!isRememberedField(document, valueId, pageKey)) {
        return null;
    }
    if (value.kind !== "null") {
        return clearField(document, valueId);
    }
    // its row stays only when the cleared field has the type of the template
    return clearField(replaceValue(document, valueId, { kind: "number", id: valueId, text: "0" }), valueId);
}
