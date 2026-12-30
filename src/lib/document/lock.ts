import type { JastriDocument } from "./document";
import { changeSettings, findItems, findValue, resolveShape } from "./edits";
import { fitsItemKind, resolveItemKind } from "./item-kind";
import type { Shape } from "./shape";
import { findItemTemplate } from "./template";
import type { Template } from "./template";
import { findMissingNames } from "./template-match";
import type { JsonValue, ListValue } from "./value";

/**
 * Document with the lock turned on, or off when it is on.
 *
 * @param document - Document to edit.
 * @returns New document.
 */
export function toggleLock(document: JastriDocument): JastriDocument {
    const { schema } = document;
    return { ...document, schema: { ...schema, isLocked: !schema.isLocked } };
}

/**
 * Whether a new item of a list can be filled in while the structure is locked.
 *
 * @param list - List to look at.
 * @param listShape - Settings of the list.
 * @param templates - Templates of the file.
 * @returns True for a list of primitive values, of a template, or of lists with an item type. A new object would stay
 * empty, and a new item of a mixed list has no type to start with.
 */
export function canStartItem(list: ListValue, listShape: Shape, templates: readonly Template[]): boolean {
    if (findItemTemplate(templates, listShape) !== undefined) {
        return true;
    }
    switch (resolveItemKind(list, listShape, templates)) {
        case "mixed":
        case "object":
            return false;
        case "list":
            return listShape.items !== undefined && hasItemType(listShape.items, templates);
        default:
            return true;
    }
}

/**
 * Whether a list takes a pasted value while the structure is locked.
 *
 * @param value - Value to paste.
 * @param list - List to paste into.
 * @param listShape - Settings of the list.
 * @param templates - Templates of the file.
 * @returns True for a null and for a value of the item type. A template also needs every field to be one of its own.
 * Always false for a mixed list.
 */
export function takesPastedItem(
    value: JsonValue,
    list: ListValue,
    listShape: Shape,
    templates: readonly Template[],
): boolean {
    const itemKind = resolveItemKind(list, listShape, templates);
    if (itemKind === "mixed") {
        return false;
    }
    const template = findItemTemplate(templates, listShape);
    if (template === undefined || value.kind === "null") {
        return fitsItemKind(value.kind, itemKind);
    }
    return findMissingNames(value, template, templates) !== null;
}

/**
 * Document with the item type of a list kept in its settings. A list without the setting has the type of its items, so
 * it would lose it with the last one.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @returns New document. The same document for a mixed list, for one that has the setting, and when another list that
 * shares the settings has other items.
 */
export function keepItemKind(document: JastriDocument, listId: number): JastriDocument {
    const { templates } = document.schema;
    const list = findValue(document.root, listId);
    const shape = resolveShape(document, listId);
    if (list?.kind !== "list" || shape.itemKind !== undefined || findItemTemplate(templates, shape) !== undefined) {
        return document;
    }
    const itemKind = resolveItemKind(list, shape, templates);
    const isShared = findItems(document, listId).every(({ kind }) => fitsItemKind(kind, itemKind));
    return itemKind === "mixed" || !isShared ? document : changeSettings(document, listId, { itemKind });
}

function hasItemType(listShape: Shape, templates: readonly Template[]): boolean {
    const hasKind = listShape.itemKind !== undefined && listShape.itemKind !== "mixed";
    return hasKind || findItemTemplate(templates, listShape) !== undefined;
}
