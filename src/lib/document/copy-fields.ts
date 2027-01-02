import type { JastriDocument } from "./document";
import { changeValues, findValue, removeEntry, renameField, replaceValue } from "./edits";
import { moveEntryInto } from "./entry-move";
import { findRenamedFormulas, putRenamedFormulas } from "./formula-renames";
import { addMissingField, clearField, findMissingFields, isRemembered } from "./missing-fields";
import type { ClearedField, Clearing } from "./missing-fields";
import { EMPTY_SHAPE, findShape } from "./shape";
import type { Shape } from "./shape";
import { findHomeValues, findOwnHome } from "./shape-home";
import type { Content } from "./shape-home";
import { findOwnTemplate } from "./template";
import type { Template } from "./template";
import { buildId, isPrimitive } from "./value";
import type { JsonValue } from "./value";

/** One field of a template, whether at its top or in an object inside it. */
export interface TemplateField {
    readonly templateKey: string;
    /** Keys that lead from the template to the field, at least one. */
    readonly keys: readonly string[];
}

/** One field of a template, as a copy of the template has it. */
export interface CopyField {
    /** Id of the copy. */
    readonly copyId: number;
    /** Value of the field. Undefined when the copy does not have the field. */
    readonly value?: JsonValue;
}

/**
 * Field of a template that stands for a value.
 *
 * @param content - Values and settings.
 * @param valueId - Id of the value.
 * @param pageKey - Key of the template that the content is the page of. Undefined for the data.
 * @returns Field, whether the template has it or not. Undefined for a value outside a template, for a copy itself, and
 * inside a list of the template.
 */
export function findTemplateField(content: Content, valueId: number, pageKey?: string): TemplateField | undefined {
    const home = findOwnHome(content, valueId);
    const templateKey = home?.templateKey ?? (home?.mixedItem === undefined ? pageKey : undefined);
    const keys = (home?.place ?? []).filter((step) => typeof step === "string");
    if (home === undefined || templateKey === undefined || keys.length === 0 || keys.length < home.place.length) {
        return undefined;
    }
    return { templateKey, keys };
}

/**
 * Whether two fields of templates are the same one.
 *
 * @param field - One field.
 * @param otherField - The other field.
 * @returns True for the same template and keys.
 */
export function isSameField(field: TemplateField, otherField: TemplateField): boolean {
    return (
        field.templateKey === otherField.templateKey &&
        field.keys.length === otherField.keys.length &&
        field.keys.every((key, index) => key === otherField.keys[index])
    );
}

/**
 * Whether one box can hold the value of a field.
 *
 * @param value - Value of the field in the template.
 * @returns True for a text, a number, and a boolean.
 */
export function isFillable(value: JsonValue): boolean {
    return value.kind === "text" || value.kind === "number" || value.kind === "boolean";
}

/**
 * Fields of a template that one box can hold, those in the objects inside it included. A formula fills in its own field.
 *
 * @param template - Template to look at.
 * @param templates - Templates of the file.
 * @returns Fields in template order. Those of an object that follows another template are not listed.
 */
export function findFillableFields(template: Template, templates: readonly Template[]): TemplateField[] {
    return findFillableAt(template.value, [], template, templates);
}

function findFillableAt(
    value: JsonValue,
    keys: readonly string[],
    template: Template,
    templates: readonly Template[],
): TemplateField[] {
    const shape = findShape(template.shape, keys) ?? EMPTY_SHAPE;
    if (keys.length > 0 && isFillable(value)) {
        return shape.formula === undefined ? [{ templateKey: template.key, keys }] : [];
    }
    const isLinked = keys.length > 0 && findOwnTemplate(templates, shape, value);
    if (value.kind !== "object" || isLinked) {
        return [];
    }
    return value.fields.flatMap((field) => findFillableAt(field.value, [...keys, field.key], template, templates));
}

/**
 * Value of a field in its template.
 *
 * @param templates - Templates of the file.
 * @param field - Field to look up.
 * @returns Default value, undefined when the template or the field is gone.
 */
export function findDefaultValue(templates: readonly Template[], field: TemplateField): JsonValue | undefined {
    const template = templates.find(({ key }) => key === field.templateKey);
    return template === undefined ? undefined : findValueAt(template.value, field.keys);
}

/**
 * Settings of a field of a template, which every copy shares.
 *
 * @param templates - Templates of the file.
 * @param field - Field to look up.
 * @returns Shape, empty without settings.
 */
export function resolveFieldShape(templates: readonly Template[], field: TemplateField): Shape {
    const template = templates.find(({ key }) => key === field.templateKey);
    return findShape(template?.shape ?? EMPTY_SHAPE, field.keys) ?? EMPTY_SHAPE;
}

/**
 * One field in every copy of its template.
 *
 * @param content - Values and settings.
 * @param field - Field to look up.
 * @returns One entry for every copy that can have the field. A copy is left out when it holds something other than a
 * object on the way to the field.
 */
export function findCopyFields(content: Content, field: TemplateField): CopyField[] {
    const copies = findHomeValues(content, { templateKey: field.templateKey, place: [] });
    return copies.flatMap((copy): CopyField[] => {
        if (!canHold(copy, field.keys)) {
            return [];
        }
        return [{ copyId: copy.id, value: findValueAt(copy, field.keys) }];
    });
}

/**
 * Document with one field set in one copy of its template. A field that the copy lacks is added at its place, and so are
 * the objects around it, which then hold nothing else.
 *
 * @param document - Document to edit.
 * @param copyId - Id of the copy.
 * @param field - Field to set.
 * @param value - Value to put there. A value that is there already keeps its id.
 * @param clearedField - The field as it was cleared in this copy before. Undefined for one that was not.
 * @returns New document, or the same document when the copy or the template cannot hold the field.
 */
export function setCopyField(
    document: JastriDocument,
    copyId: number,
    { templateKey, keys }: TemplateField,
    value: JsonValue,
    clearedField?: ClearedField,
): JastriDocument {
    let object = findValue(document.root, copyId);
    let templateObject: JsonValue | undefined = document.schema.templates.find(({ key }) => key === templateKey)?.value;
    for (const [index, key] of keys.entries()) {
        if (object?.kind !== "object" || templateObject?.kind !== "object") {
            return document;
        }
        const next = findValueAt(object, [key]);
        if (next === undefined) {
            const newField = { key, value: buildAround(value, keys.slice(index + 1)) };
            const isField = index === keys.length - 1; // else an object around it is gone too
            return addMissingField(document, object.id, templateObject, newField, isField ? clearedField : undefined);
        }
        object = next;
        templateObject = findValueAt(templateObject, [key]);
    }
    return object === undefined ? document : replaceValue(document, object.id, value);
}

/**
 * Document with one field cleared out of one copy of its template.
 *
 * @param document - Document to edit.
 * @param copyId - Id of the copy.
 * @param field - Field to clear.
 * @returns New document, and the field to put back once it is filled again. Null when the copy has to keep the field, as
 * for a value of another kind than in the template.
 */
export function clearCopyField(
    document: JastriDocument,
    copyId: number,
    { templateKey, keys }: TemplateField,
): Clearing | null {
    const copy = findValue(document.root, copyId);
    const template = document.schema.templates.find(({ key }) => key === templateKey);
    if (copy === undefined || template === undefined) {
        return null;
    }
    const object = findValueAt(copy, keys.slice(0, -1));
    const templateObject = findValueAt(template.value, keys.slice(0, -1));
    const value = findValueAt(copy, keys);
    if (object?.kind !== "object" || templateObject?.kind !== "object" || value === undefined) {
        return null;
    }
    return isRemembered(object, templateObject, value.id) ? clearField(document, value.id) : null;
}

/**
 * Document with one field set in every copy of its template that lacks it. No value that is there changes.
 *
 * @param document - Document to edit.
 * @param field - Field to set.
 * @param buildValue - Gives the value for one copy, each time with new ids.
 * @returns New document, or the same document when no copy lacks the field.
 */
export function fillCopyFields(
    document: JastriDocument,
    field: TemplateField,
    buildValue: () => JsonValue,
): JastriDocument {
    const lackingFields = findCopyFields(document, field).filter((copyField) => copyField.value === undefined);
    return setCopyFields(document, new Set(lackingFields.map(({ copyId }) => copyId)), field, buildValue);
}

/**
 * Ids of the copies in which a field can be set without the loss of an object or a list.
 *
 * @param content - Values and settings.
 * @param field - Field to look up.
 * @returns Ids of the copies that lack the field or have a primitive value there.
 */
export function findReplaceableCopies(content: Content, field: TemplateField): ReadonlySet<number> {
    const replaceableFields = findCopyFields(content, field).filter(({ value }) => {
        return value === undefined || isPrimitive(value);
    });
    return new Set(replaceableFields.map(({ copyId }) => copyId));
}

/**
 * Document with one field set in every copy of its template, whether the copy has it or not. An object or a list that a
 * copy has there instead stays.
 *
 * @param document - Document to edit.
 * @param field - Field to set.
 * @param buildValue - Gives the value for one copy, each time with new ids.
 * @returns New document, or the same document when no copy can take the value.
 */
export function replaceCopyFields(
    document: JastriDocument,
    field: TemplateField,
    buildValue: () => JsonValue,
): JastriDocument {
    return setCopyFields(document, findReplaceableCopies(document, field), field, buildValue);
}

// one pass, a list may hold thousands of copies
function setCopyFields(
    document: JastriDocument,
    copyIds: ReadonlySet<number>,
    field: TemplateField,
    buildValue: () => JsonValue,
): JastriDocument {
    const root = changeValues(document.root, copyIds, (copy) => {
        return setCopyField({ ...document, root: copy }, copy.id, field, buildValue()).root;
    });
    return root === document.root ? document : { ...document, root };
}

/**
 * Ids of the copies in which a field can be renamed along with the one of the template.
 *
 * @param content - Values and settings.
 * @param field - Field with its old key.
 * @param newKey - New key of the field.
 * @returns Ids of the copies that have the old key and not the new one.
 */
export function findRenamableCopies(content: Content, field: TemplateField, newKey: string): ReadonlySet<number> {
    const newField = { ...field, keys: [...field.keys.slice(0, -1), newKey] };
    const takenIds = findCopiesWith(content, newField);
    return new Set([...findCopiesWith(content, field)].filter((id) => !takenIds.has(id)));
}

/**
 * Ids of the copies that have a field.
 *
 * @param content - Values and settings.
 * @param field - Field to look for.
 * @returns Ids of the copies.
 */
export function findCopiesWith(content: Content, field: TemplateField): ReadonlySet<number> {
    const presentFields = findCopyFields(content, field).filter(({ value }) => value !== undefined);
    return new Set(presentFields.map(({ copyId }) => copyId));
}

/**
 * Document with a field renamed in every copy of its template. A copy that has the new key already is left alone.
 * No value changes, and of the settings only the formulas outside the template that use the field.
 *
 * @param document - Document to edit.
 * @param field - Field with its old key.
 * @param newKey - New key of the field.
 * @returns New document, or the same document when no copy has the field.
 */
export function renameCopyFields(document: JastriDocument, field: TemplateField, newKey: string): JastriDocument {
    const copyIds = findRenamableCopies(document, field, newKey);
    const renamed = changeCopyFields(document, copyIds, field, (page, valueId) => renameField(page, valueId, newKey));
    const newKeys = new Map<number, string>();
    for (const { copyId, value } of findCopyFields(document, field)) {
        if (value !== undefined && copyIds.has(copyId)) {
            newKeys.set(value.id, newKey);
        }
    }
    return putRenamedFormulas(renamed, findRenamedFormulas(document, newKeys, true));
}

/**
 * Ids of the copies in which a field can be moved along with the one of the template.
 *
 * @param content - Values and settings.
 * @param field - Field at its old place.
 * @param newField - The same field at its new place, in another object of the template.
 * @returns Ids of the copies that have the field at the old place and the object at the new one, without such a field.
 */
export function findMovableCopies(
    content: Content,
    field: TemplateField,
    newField: TemplateField,
): ReadonlySet<number> {
    const copies = findHomeValues(content, { templateKey: field.templateKey, place: [] });
    const movable = copies.filter((copy) => {
        const hasField = findValueAt(copy, field.keys) !== undefined;
        const hasObject = findValueAt(copy, newField.keys.slice(0, -1))?.kind === "object";
        return hasField && hasObject && findValueAt(copy, newField.keys) === undefined;
    });
    return new Set(movable.map(({ id }) => id));
}

/**
 * Document with a field moved to another object in every copy of its template. A copy that cannot take it there is left
 * alone. No value and no setting changes.
 *
 * @param document - Document to edit.
 * @param field - Field at its old place.
 * @param newField - The same field at its new place, where the template has it already.
 * @returns New document, or the same document when no copy can take the field.
 */
export function moveCopyFields(
    document: JastriDocument,
    field: TemplateField,
    newField: TemplateField,
): JastriDocument {
    const objectKeys = newField.keys.slice(0, -1);
    const newKey = newField.keys[newField.keys.length - 1];
    const template = document.schema.templates.find(({ key }) => key === newField.templateKey);
    const templateObject = template === undefined ? undefined : findValueAt(template.value, objectKeys);
    return changeCopyFields(document, findMovableCopies(document, field, newField), field, (page, valueId) => {
        const object = findValueAt(page.root, objectKeys);
        if (object?.kind !== "object" || templateObject?.kind !== "object") {
            return page;
        }
        const missing = findMissingFields(object, templateObject).find(({ templateField }) => {
            return templateField.key === newKey;
        });
        const index = missing?.index ?? object.fields.length;
        return moveEntryInto(page, valueId, object.id, index, newKey).document;
    });
}

/**
 * Document without a field in every copy of its template. The settings stay.
 *
 * @param document - Document to edit.
 * @param field - Field to remove.
 * @returns New document, or the same document when no copy has the field.
 */
export function removeCopyFields(document: JastriDocument, field: TemplateField): JastriDocument {
    return changeCopyFields(document, findCopiesWith(document, field), field, removeEntry);
}

function changeCopyFields(
    document: JastriDocument,
    copyIds: ReadonlySet<number>,
    { keys }: TemplateField,
    change: (holder: JastriDocument, valueId: number) => JastriDocument,
): JastriDocument {
    const root = changeValues(document.root, copyIds, (copy) => {
        const value = findValueAt(copy, keys);
        return value === undefined ? copy : change({ ...document, root: copy }, value.id).root;
    });
    return root === document.root ? document : { ...document, root };
}

function canHold(copy: JsonValue, keys: readonly string[]): boolean {
    let value: JsonValue | undefined = copy;
    for (const key of keys) {
        if (value === undefined) {
            return true; // the object is added with the field
        }
        if (value.kind !== "object") {
            return false;
        }
        value = findValueAt(value, [key]);
    }
    return true;
}

function findValueAt(value: JsonValue, keys: readonly string[]): JsonValue | undefined {
    let found: JsonValue | undefined = value;
    for (const key of keys) {
        found = found?.kind === "object" ? found.fields.find((field) => field.key === key)?.value : undefined;
    }
    return found;
}

// one object for each key, the first key outermost
function buildAround(value: JsonValue, keys: readonly string[]): JsonValue {
    let outer = value;
    for (const key of keys.toReversed()) {
        outer = { kind: "object", id: buildId(), fields: [{ key, value: outer }] };
    }
    return outer;
}
