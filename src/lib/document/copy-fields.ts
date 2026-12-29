import type { JastriDocument } from "./document";
import { changeValues, findValue, removeEntry, renameField, replaceValue } from "./edits";
import { addMissingField } from "./missing-fields";
import { EMPTY_SHAPE, findShape } from "./shape";
import type { Shape } from "./shape";
import { findHomeValues, findOwnHome } from "./shape-home";
import type { Content } from "./shape-home";
import { findOwnTemplate } from "./template";
import type { Template } from "./template";
import { buildId, copyValue } from "./value";
import type { JsonValue } from "./value";

/** One field of a template, whether at its top or in a group inside it. */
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
 * Fields of a template that one box can hold, those in the groups inside it included.
 *
 * @param template - Template to look at.
 * @param templates - Templates of the file.
 * @returns Fields in template order. Those of a group that follows another template are not listed.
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
    if (keys.length > 0 && isFillable(value)) {
        return [{ templateKey: template.key, keys }];
    }
    const isLinked =
        keys.length > 0 && findOwnTemplate(templates, findShape(template.shape, keys) ?? EMPTY_SHAPE, value);
    if (value.kind !== "group" || isLinked) {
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
 * Name of a field of a template on screen.
 *
 * @param templates - Templates of the file.
 * @param field - Field to look up.
 * @returns Labels or keys on the way to the field, such as "Size > cm".
 */
export function findFieldName(templates: readonly Template[], { templateKey, keys }: TemplateField): string {
    const names = keys.map((key, index) => {
        return resolveFieldShape(templates, { templateKey, keys: keys.slice(0, index + 1) }).label ?? key;
    });
    return names.join(" > ");
}

/**
 * One field in every copy of its template.
 *
 * @param content - Values and settings.
 * @param field - Field to look up.
 * @returns One entry for every copy that can have the field. A copy is left out when it holds something other than a
 * group on the way to the field.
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
 * the groups around it, which then hold nothing else.
 *
 * @param document - Document to edit.
 * @param copyId - Id of the copy.
 * @param field - Field to set.
 * @param value - Value to put there. A value that is there already keeps its id.
 * @returns New document, or the same document when the copy or the template cannot hold the field.
 */
export function setCopyField(
    document: JastriDocument,
    copyId: number,
    { templateKey, keys }: TemplateField,
    value: JsonValue,
): JastriDocument {
    let group = findValue(document.root, copyId);
    let templateGroup: JsonValue | undefined = document.schema.templates.find(({ key }) => key === templateKey)?.value;
    for (const [index, key] of keys.entries()) {
        if (group?.kind !== "group" || templateGroup?.kind !== "group") {
            return document;
        }
        const next = findValueAt(group, [key]);
        if (next === undefined) {
            const newField = { key, value: buildAround(value, keys.slice(index + 1)) };
            return addMissingField(document, group.id, templateGroup, newField);
        }
        group = next;
        templateGroup = findValueAt(templateGroup, [key]);
    }
    return group === undefined ? document : replaceValue(document, group.id, value);
}

/**
 * Document with one field set in every copy of its template that lacks it. No value that is there changes.
 *
 * @param document - Document to edit.
 * @param field - Field to set.
 * @param value - Value to put there. Each copy gets one of its own.
 * @returns New document, or the same document when no copy lacks the field.
 */
export function fillCopyFields(document: JastriDocument, field: TemplateField, value: JsonValue): JastriDocument {
    const lackingFields = findCopyFields(document, field).filter((copyField) => copyField.value === undefined);
    const copyIds = new Set(lackingFields.map(({ copyId }) => copyId));
    // one pass, a list may hold thousands of copies
    const root = changeValues(document.root, copyIds, (copy) => {
        return setCopyField({ ...document, root: copy }, copy.id, field, copyValue(value)).root;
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
 * No value and no setting changes.
 *
 * @param document - Document to edit.
 * @param field - Field with its old key.
 * @param newKey - New key of the field.
 * @returns New document, or the same document when no copy has the field.
 */
export function renameCopyFields(document: JastriDocument, field: TemplateField, newKey: string): JastriDocument {
    const copyIds = findRenamableCopies(document, field, newKey);
    return changeCopyFields(document, copyIds, field, (page, valueId) => renameField(page, valueId, newKey));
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
            return true; // the group is added with the field
        }
        if (value.kind !== "group") {
            return false;
        }
        value = findValueAt(value, [key]);
    }
    return true;
}

function findValueAt(value: JsonValue, keys: readonly string[]): JsonValue | undefined {
    let found: JsonValue | undefined = value;
    for (const key of keys) {
        found = found?.kind === "group" ? found.fields.find((field) => field.key === key)?.value : undefined;
    }
    return found;
}

// one group for each key, the first key outermost
function buildAround(value: JsonValue, keys: readonly string[]): JsonValue {
    let outer = value;
    for (const key of keys.toReversed()) {
        outer = { kind: "group", id: buildId(), fields: [{ key, value: outer }] };
    }
    return outer;
}
