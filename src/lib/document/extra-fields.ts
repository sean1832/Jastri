import type { JastriDocument } from "./document";
import { addField, findParent, findValue } from "./edits";
import { EMPTY_SHAPE, findShape, replaceShape } from "./shape";
import type { Place, Shape } from "./shape";
import { findHomeValues, findOwnHome, findShapeHome } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import { copyBlank, findOwnTemplate } from "./template";
import type { Template } from "./template";
import { setItemKinds } from "./template-edits";
import type { Field, GroupValue, JsonValue } from "./value";

/** A field of a group that the template does not have. */
export interface ExtraField {
    readonly field: Field;
    /** Group that holds the field. */
    readonly group: GroupValue;
    /** Way from the template to the field. */
    readonly place: Place;
}

/**
 * Fields of a group that its template does not have, those in the groups inside it included.
 *
 * @param group - Group that follows the template.
 * @param template - Template to compare with.
 * @param templates - Templates of the file.
 * @returns Extra fields in file order. The fields inside an extra group are not listed on their own, and neither are those
 * of a group that follows a template of its own.
 */
export function findExtraFields(group: GroupValue, template: Template, templates: readonly Template[]): ExtraField[] {
    if (template.value.kind !== "group") {
        return [];
    }
    return findExtrasAt(group, template.value, [], template.shape, templates);
}

function findExtrasAt(
    group: GroupValue,
    templateGroup: GroupValue,
    groupPlace: Place,
    templateShape: Shape,
    templates: readonly Template[],
): ExtraField[] {
    return group.fields.flatMap((field): ExtraField[] => {
        const place = [...groupPlace, field.key];
        const { value } = field;
        const templateValue = templateGroup.fields.find(({ key }) => key === field.key)?.value;
        if (templateValue === undefined) {
            return [{ field, group, place }];
        }
        const isLinked =
            findOwnTemplate(templates, findShape(templateShape, place) ?? EMPTY_SHAPE, value) !== undefined;
        if (isLinked || value.kind !== "group" || templateValue.kind !== "group") {
            return [];
        }
        return findExtrasAt(value, templateValue, place, templateShape, templates);
    });
}

/**
 * Document with every extra field of a group added to the template that it follows, blank. No value changes. Every other
 * group that follows the template then lacks them.
 *
 * @param document - Document to edit.
 * @param groupId - Id of the group that follows the template.
 * @returns New document, or the same document without an extra field or a template.
 */
export function updateTemplate(document: JastriDocument, groupId: number): JastriDocument {
    const home = findShapeHome(document, groupId);
    const template = findHomeTemplate(document, home);
    const group = findValue(document.root, groupId);
    if (template === undefined || home?.place.length !== 0 || group?.kind !== "group") {
        return document;
    }
    return addExtraFields(document, template, findExtraFields(group, template, document.schema.templates));
}

/**
 * Document with one extra field added to the template of the group around it, blank. No value changes.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @returns New document, or the same document when the field is not extra.
 */
export function addFieldToTemplate(document: JastriDocument, valueId: number): JastriDocument {
    const home = findOwnHome(document, valueId);
    const template = findHomeTemplate(document, home);
    const group = findParent(document.root, valueId);
    const field = group?.kind === "group" ? group.fields.find(({ value }) => value.id === valueId) : undefined;
    if (home === undefined || template === undefined || group?.kind !== "group" || field === undefined) {
        return document;
    }
    return addExtraFields(document, template, [{ field, group, place: home.place }]);
}

function findHomeTemplate({ schema }: JastriDocument, home: ShapeHome | undefined): Template | undefined {
    return schema.templates.find(({ key }) => key === home?.templateKey);
}

function addExtraFields(
    document: JastriDocument,
    template: Template,
    extraFields: readonly ExtraField[],
): JastriDocument {
    let changed = template;
    for (const extraField of extraFields) {
        changed = addExtraField(document, changed, extraField);
    }
    if (changed === template) {
        return document;
    }
    const templates = document.schema.templates.map((other) => (other === template ? changed : other));
    return { ...document, schema: { ...document.schema, templates } };
}

// after the same field as in the item, so no row of the item moves
function addExtraField(document: JastriDocument, template: Template, { field, group, place }: ExtraField): Template {
    const templateGroup = findTemplateValue(template.value, place.slice(0, -1));
    if (templateGroup?.kind !== "group") {
        return template;
    }
    const keys = templateGroup.fields.map(({ key }) => key);
    if (keys.includes(field.key)) {
        return template; // a file may repeat a key
    }
    let index = 0;
    for (const { key } of group.fields.slice(0, group.fields.indexOf(field))) {
        index = keys.includes(key) ? keys.indexOf(key) + 1 : index;
    }
    const holder = { ...document, root: template.value };
    const value = addField(holder, templateGroup.id, index, field.key, copyBlank(field.value)).root;
    if (value.kind !== "group") {
        return template; // never, only a group holds fields
    }
    const values = findHomeValues(document, { templateKey: template.key, place });
    const fieldShape = findShape(template.shape, place) ?? EMPTY_SHAPE;
    const newFieldShape = setItemKinds(field.value, values, fieldShape, document.schema.templates);
    const shape = newFieldShape === fieldShape ? template.shape : replaceShape(template.shape, place, newFieldShape);
    return { ...template, value, shape };
}

// undefined where the template has nothing, and inside its lists
function findTemplateValue(templateValue: JsonValue, place: Place): JsonValue | undefined {
    let value: JsonValue | undefined = templateValue;
    for (const step of place) {
        const fields: readonly Field[] = value?.kind === "group" ? value.fields : [];
        value = fields.find(({ key }) => key === step)?.value;
    }
    return value;
}
