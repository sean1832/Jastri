import type { JastriDocument } from "./document";
import { findItems, findParent, findValue, resolveShape, retypeItems } from "./edits";
import { resolveItemKind } from "./item-kind";
import { buildTemplateKey } from "./schema";
import type { Schema } from "./schema";
import { EMPTY_SHAPE, dropFieldSettings, isEmptyShape, pickFieldSettings } from "./shape";
import type { Shape } from "./shape";
import { findHomeValues, findOwnHome, isSharedHome, makeMixedList, readHomeShape, writeHomeShape } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import { copyBlank, findItemTemplate, findOwnTemplate } from "./template";
import type { Template } from "./template";
import { findMissingNames } from "./template-match";
import { buildId } from "./value";
import type { JsonValue } from "./value";

/**
 * Document with a new template made from an object or list. No value changes.
 * The object or list follows it from now on. For an item of a list of objects or of lists, the whole list does. One
 * that follows a template already keeps that one.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the object or list.
 * @param name - Name of the template.
 * @returns New document, or the same document when no object or list has the id.
 */
export function makeTemplate(document: JastriDocument, valueId: number, name: string): JastriDocument {
    const { schema } = document;
    const value = findValue(document.root, valueId);
    const home = findOwnHome(document, valueId);
    if (home === undefined || (value?.kind !== "object" && value?.kind !== "list")) {
        return document;
    }
    const parent = findParent(document.root, valueId);
    const listShape = parent?.kind === "list" ? resolveShape(document, parent.id) : EMPTY_SHAPE;
    const isFollowing =
        parent?.kind === "list" &&
        findItemTemplate(schema.templates, listShape) === undefined &&
        resolveItemKind(parent, listShape, schema.templates) === value.kind;

    const values = isFollowing ? findItems(document, parent.id) : findHomeValues(document, home);
    const oldShape = dropFieldSettings(resolveShape(document, valueId));
    const shape = setItemKinds(value, values, oldShape, schema.templates);
    const template: Template = { key: buildTemplateKey(schema, name), name, value: copyBlank(value), shape };
    const added = { ...document, schema: { ...schema, templates: [...schema.templates, template] } };
    if (isFollowing) {
        return retypeItems(added, parent.id, template, (item) => item);
    }
    const hasTemplate = findOwnTemplate(schema.templates, readHomeShape(schema, home), value) !== undefined;
    return hasTemplate || isTemplateItem(home) ? added : writeHomeShape(added, home, linkShape(schema, home, template));
}

/**
 * Document with a new template that is an empty object. Nothing follows it yet.
 *
 * @param document - Document to edit.
 * @param name - Name of the template.
 * @returns New document. The new template is the last one.
 */
export function addTemplate(document: JastriDocument, name: string): JastriDocument {
    const { schema } = document;
    const template: Template = {
        key: buildTemplateKey(schema, name),
        name,
        value: { kind: "object", id: buildId(), fields: [] },
        shape: EMPTY_SHAPE,
    };
    return { ...document, schema: { ...schema, templates: [...schema.templates, template] } };
}

// a field that follows a template keeps its description and the like
function linkShape(schema: Schema, home: ShapeHome, { key }: Template): Shape {
    return { ...pickFieldSettings(readHomeShape(schema, home)), templateKey: key };
}

// whether the value follows a template through its list
function isTemplateItem({ templateKey, place }: ShapeHome): boolean {
    return templateKey !== undefined && place.length === 0;
}

/**
 * Document with a new copy of a template that follows it. No value changes.
 * In a list without an item type yet, the list follows the template. A list of another type becomes a mixed list.
 *
 * @param document - Document to edit. It holds the copy already.
 * @param copyId - Id of the copy.
 * @param template - Template that the copy was made from.
 * @returns New document, or the same document when the copy follows the template already, when its place shares other
 * settings, and when no value has the id.
 */
export function linkCopy(document: JastriDocument, copyId: number, template: Template): JastriDocument {
    const parent = findParent(document.root, copyId);
    if (parent?.kind !== "list") {
        return writeLink(document, copyId, template);
    }
    const { itemKind, itemTemplateKey, items } = resolveShape(document, parent.id);
    if (itemTemplateKey === template.key) {
        return document;
    }
    const hasItemType = itemKind !== undefined || itemTemplateKey !== undefined || items !== undefined;
    if (!hasItemType && parent.items.length === 1) {
        return retypeItems(document, parent.id, template, (item) => item);
    }
    return writeLink(makeMixedList(document, parent.id), copyId, template);
}

/**
 * Document with a value that no longer follows its template. It keeps a copy of the settings. No value changes.
 * Its list becomes a mixed list when it was one of the template.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the object or list.
 * @returns New document, or the same document when the value follows no template.
 */
export function detachFromTemplate(document: JastriDocument, valueId: number): JastriDocument {
    const oldHome = findOwnHome(document, valueId);
    const parent = findParent(document.root, valueId);
    const isListItem = oldHome !== undefined && isTemplateItem(oldHome) && parent !== undefined;
    const loose = isListItem ? makeMixedList(document, parent.id) : document;

    const home = findOwnHome(loose, valueId);
    const value = findValue(loose.root, valueId);
    if (home === undefined || value === undefined) {
        return document;
    }
    const oldShape = readHomeShape(loose.schema, home);
    const template = findOwnTemplate(loose.schema.templates, oldShape, value);
    if (template === undefined) {
        return document;
    }
    return writeHomeShape(loose, home, { ...dropFieldSettings(template.shape), ...pickFieldSettings(oldShape) });
}

/**
 * Document with a value that follows a template from now on. The settings of the template replace its own. No value
 * changes. An item takes its list along where `attachItems` does.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the object or list.
 * @param template - Template of the document to follow.
 * @returns New document, or the same document when the value does not fit the template.
 */
export function attachToTemplate(document: JastriDocument, valueId: number, template: Template): JastriDocument {
    const value = findValue(document.root, valueId);
    const home = findOwnHome(document, valueId);
    if (value === undefined || home === undefined) {
        return document;
    }
    if (findMissingNames(value, template, document.schema.templates) === null) {
        return document;
    }
    const parent = findParent(document.root, valueId);
    if (parent?.kind === "list") {
        return attachItems(document, parent.id, new Set([valueId]), template);
    }
    return writeHomeShape(document, home, linkShape(document.schema, home, template));
}

/**
 * Document with items that follow a template from now on. The whole list follows once every item does, or when all items
 * of a list of one type fit the template. Otherwise the list becomes a mixed list. No value changes.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param itemIds - Ids of items that fit the template, in the list or in one that shares its settings.
 * @param template - Template of the document to follow.
 * @returns New document, or the same document when no list has the id.
 */
export function attachItems(
    document: JastriDocument,
    listId: number,
    itemIds: ReadonlySet<number>,
    template: Template,
): JastriDocument {
    const { templates, itemShapes } = document.schema;
    const list = findValue(document.root, listId);
    if (list?.kind !== "list") {
        return document;
    }
    const isMixed = resolveItemKind(list, resolveShape(document, listId), templates) === "mixed";
    const isWholeList = findItems(document, listId).every((item) => {
        if (item.kind === "null" || itemIds.has(item.id)) {
            return true;
        }
        if (isMixed) {
            return findOwnTemplate(templates, itemShapes.get(item.id) ?? EMPTY_SHAPE, item)?.key === template.key;
        }
        return findMissingNames(item, template, templates) !== null;
    });
    if (isWholeList) {
        return retypeItems(document, listId, template, (item) => item);
    }
    const mixed = makeMixedList(document, listId);
    const newItemShapes = new Map(mixed.schema.itemShapes);
    for (const id of itemIds) {
        newItemShapes.set(id, { templateKey: template.key });
    }
    return { ...mixed, schema: { ...mixed.schema, itemShapes: newItemShapes } };
}

/**
 * Document with a template renamed. Its key stays, so everything that follows it still does.
 *
 * @param document - Document to edit.
 * @param templateKey - Key of the template.
 * @param name - New name.
 * @returns New document, or the same document when the template has the name already or is gone.
 */
export function renameTemplate(document: JastriDocument, templateKey: string, name: string): JastriDocument {
    const { schema } = document;
    if (schema.templates.every((template) => template.key !== templateKey || template.name === name)) {
        return document;
    }
    const templates = schema.templates.map((template) => {
        return template.key === templateKey ? { ...template, name } : template;
    });
    return { ...document, schema: { ...schema, templates } };
}

/**
 * Document without a template. No value changes. Everything that followed it keeps a copy of the settings.
 *
 * @param document - Document to edit.
 * @param templateKey - Key of the template.
 * @returns New document, or the same document when the template is gone already.
 */
export function deleteTemplate(document: JastriDocument, templateKey: string): JastriDocument {
    const { rootShape, templates, itemShapes } = document.schema;
    const template = templates.find(({ key }) => key === templateKey);
    if (template === undefined) {
        return document;
    }
    const ownShape = replaceLinks(dropFieldSettings(template.shape), template, EMPTY_SHAPE); // a copy inside itself has nothing to keep
    const newItemShapes = new Map<number, Shape>();
    for (const [id, shape] of itemShapes) {
        const newShape = replaceLinks(shape, template, ownShape);
        if (!isEmptyShape(newShape)) {
            newItemShapes.set(id, newShape);
        }
    }
    const otherTemplates = templates.filter((other) => other !== template);
    return {
        ...document,
        schema: {
            ...document.schema,
            rootShape: replaceLinks(rootShape, template, ownShape),
            templates: otherTemplates.map((other) => ({
                ...other,
                shape: replaceLinks(other.shape, template, ownShape),
            })),
            itemShapes: newItemShapes,
        },
    };
}

// shape with the settings of a template in every place that follows it
function replaceLinks(shape: Shape, template: Template, ownShape: Shape): Shape {
    if (shape.templateKey === template.key) {
        return { ...ownShape, ...pickFieldSettings(shape) };
    }
    const fields = new Map<string, Shape>();
    for (const [key, fieldShape] of shape.fields ?? []) {
        const newFieldShape = replaceLinks(fieldShape, template, ownShape);
        if (!isEmptyShape(newFieldShape)) {
            fields.set(key, newFieldShape);
        }
    }
    const replaced = shape.fields === undefined ? shape : { ...shape, fields };
    if (shape.itemTemplateKey === template.key) {
        const items = isEmptyShape(ownShape) ? undefined : ownShape;
        return { ...replaced, itemTemplateKey: undefined, itemKind: template.value.kind, items };
    }
    if (shape.items === undefined) {
        return replaced;
    }
    const items = replaceLinks(shape.items, template, ownShape);
    return { ...replaced, items: isEmptyShape(items) ? undefined : items };
}

function writeLink(document: JastriDocument, copyId: number, { key }: Template): JastriDocument {
    const home = findOwnHome(document, copyId);
    if (home === undefined || (isSharedHome(home) && !isEmptyShape(readHomeShape(document.schema, home)))) {
        return document; // the settings of other values stay
    }
    return writeHomeShape(document, home, { templateKey: key });
}

/**
 * Shape of a value in a template that tells the item types of its lists. The lists of a template are empty, so they do
 * not tell it themselves.
 *
 * @param source - Value that the template takes over.
 * @param values - Values at the same place in every item, the source included.
 * @param shape - Shape of the place.
 * @param templates - Templates of the file.
 * @returns New shape, or the same shape without a list to remember. A list whose items differ stays open.
 */
export function setItemKinds(
    source: JsonValue,
    values: readonly JsonValue[],
    shape: Shape,
    templates: readonly Template[],
): Shape {
    if (shape.templateKey !== undefined) {
        return shape; // that template tells it
    }
    if (source.kind === "list") {
        if (shape.itemKind !== undefined || shape.itemTemplateKey !== undefined) {
            return shape;
        }
        const lists = values.filter((value) => value.kind === "list" && value.items.length > 0);
        const itemKinds = new Set(
            lists.map((list) => (list.kind === "list" ? resolveItemKind(list, shape, templates) : "mixed")),
        );
        const [itemKind] = itemKinds;
        return itemKinds.size === 1 && itemKind !== "mixed" ? { ...shape, itemKind } : shape;
    }
    if (source.kind !== "object") {
        return shape;
    }
    const fields = new Map(shape.fields);
    for (const field of source.fields) {
        const fieldValues = values.flatMap((value) => {
            const siblings = value.kind === "object" ? value.fields : [];
            return siblings.filter(({ key }) => key === field.key).map((sibling) => sibling.value);
        });
        const fieldShape = setItemKinds(field.value, fieldValues, fields.get(field.key) ?? EMPTY_SHAPE, templates);
        if (!isEmptyShape(fieldShape)) {
            fields.set(field.key, fieldShape);
        }
    }
    return fields.size === 0 ? shape : { ...shape, fields };
}
