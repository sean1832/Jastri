import type { JastriDocument } from "./document";
import { findItems, findParent, findValue, resolveShape, retypeItems } from "./edits";
import { resolveItemKind } from "./item-kind";
import { buildTemplateKey } from "./schema";
import { EMPTY_SHAPE, isEmptyShape } from "./shape";
import type { Shape } from "./shape";
import { findShapeHome, isSharedHome, makeMixedList, readHomeShape, writeHomeShape } from "./shape-home";
import { copyBlank, findItemTemplate } from "./template";
import type { Template } from "./template";
import type { JsonValue } from "./value";

/**
 * Document with a new template made from a group or list. No value changes.
 * A list of groups or of lists follows the template made from its item. Anything else has no link to it.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the group or list.
 * @param name - Name of the template.
 * @returns New document, or the same document when no group or list has the id.
 */
export function makeTemplate(document: JastriDocument, valueId: number, name: string): JastriDocument {
    const { schema } = document;
    const value = findValue(document.root, valueId);
    if (value?.kind !== "group" && value?.kind !== "list") {
        return document;
    }
    const parent = findParent(document.root, valueId);
    const listShape = parent?.kind === "list" ? resolveShape(document, parent.id) : EMPTY_SHAPE;
    const isFollowing =
        parent?.kind === "list" &&
        findItemTemplate(schema.templates, listShape) === undefined &&
        resolveItemKind(parent, listShape, schema.templates) === value.kind;

    const values = isFollowing ? findItems(document, parent.id) : [value];
    const shape = setItemKinds(value, values, resolveShape(document, valueId), schema.templates);
    const template: Template = { key: buildTemplateKey(schema, name), name, value: copyBlank(value), shape };
    const added = { ...document, schema: { ...schema, templates: [...schema.templates, template] } };
    return isFollowing ? retypeItems(added, parent.id, template, (item) => item) : added;
}

/**
 * Document with the settings of a template given to a new copy of it. No value changes.
 * In a list without an item type yet, the list follows the template. A list of another type becomes a mixed list.
 *
 * @param document - Document to edit. It holds the copy already.
 * @param copyId - Id of the copy.
 * @param template - Template that the copy was made from.
 * @returns New document, or the same document when the settings reach the copy already or no value has the id.
 */
export function setCopySettings(document: JastriDocument, copyId: number, template: Template): JastriDocument {
    const parent = findParent(document.root, copyId);
    if (parent?.kind !== "list") {
        return writeCopyShape(document, copyId, template);
    }
    const { itemKind, itemTemplateKey, items } = resolveShape(document, parent.id);
    if (itemTemplateKey === template.key) {
        return document;
    }
    const hasItemType = itemKind !== undefined || itemTemplateKey !== undefined || items !== undefined;
    if (!hasItemType && parent.items.length === 1) {
        return retypeItems(document, parent.id, template, (item) => item);
    }
    return writeCopyShape(makeMixedList(document, parent.id), copyId, template);
}

function writeCopyShape(document: JastriDocument, copyId: number, { shape }: Template): JastriDocument {
    const home = findShapeHome(document, copyId);
    if (home === undefined || (isSharedHome(home) && !isEmptyShape(readHomeShape(document.schema, home)))) {
        return document; // the settings of other values stay
    }
    return writeHomeShape(document, home, shape);
}

// a template holds empty lists, so its shape has to tell what they are for. Lists that differ stay open
function setItemKinds(
    source: JsonValue,
    values: readonly JsonValue[],
    shape: Shape,
    templates: readonly Template[],
): Shape {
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
    if (source.kind !== "group") {
        return shape;
    }
    const fields = new Map(shape.fields);
    for (const field of source.fields) {
        const fieldValues = values.flatMap((value) => {
            const siblings = value.kind === "group" ? value.fields : [];
            return siblings.filter(({ key }) => key === field.key).map((sibling) => sibling.value);
        });
        const fieldShape = setItemKinds(field.value, fieldValues, fields.get(field.key) ?? EMPTY_SHAPE, templates);
        if (!isEmptyShape(fieldShape)) {
            fields.set(field.key, fieldShape);
        }
    }
    return fields.size === 0 ? shape : { ...shape, fields };
}
