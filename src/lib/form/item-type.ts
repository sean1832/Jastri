import type { JastriDocument } from "../document/document";
import { changeItemSettings, changeSettings, findItems, resolveShape, retypeItems } from "../document/edits";
import { makeMixedList } from "../document/shape-home";
import type { Content } from "../document/shape-home";
import { fitsItemKind, resolveItemKind } from "../document/item-kind";
import { EMPTY_SHAPE } from "../document/shape";
import type { ItemKind, Shape } from "../document/shape";
import type { Template } from "../document/template";
import { findItemTemplate } from "../document/template";
import { copyValue } from "../document/value";
import type { JsonValue, ListValue } from "../document/value";
import { buildFirstValue, buildTypeSettings, convertValue, getFieldTypeLook, needsTypeSettings } from "./field-types";
import type { FieldType } from "./field-types";

/** What the user picks for the items of a list. */
export type ItemType = "mixed" | Exclude<FieldType, "null"> | Template;

/**
 * Item type of a list.
 *
 * @param list - List to look at.
 * @param listShape - Settings of the list.
 * @param templates - Templates of the file.
 * @returns Type that all items share. Mixed for items that differ and for an empty list without a type.
 */
export function getItemType(list: ListValue, listShape: Shape, templates: readonly Template[]): ItemType {
    const template = findItemTemplate(templates, listShape);
    if (template !== undefined) {
        return template;
    }
    const itemKind = resolveItemKind(list, listShape, templates);
    return itemKind === "text" ? (listShape.items?.textType ?? "text") : itemKind;
}

/**
 * Kind of JSON that an item type stands for.
 *
 * @param itemType - Type of the items.
 * @returns Kind, such as text for Colour, and object for a template of an object.
 */
export function getItemKind(itemType: ItemType): ItemKind {
    if (itemType === "mixed") {
        return "mixed";
    }
    if (typeof itemType !== "string") {
        return itemType.value.kind;
    }
    const { kind } = getFieldTypeLook(itemType);
    return kind === "null" ? "mixed" : kind; // no item type is a null
}

/**
 * Name of a list with an item type.
 *
 * @param itemType - Type of the items.
 * @returns Name on screen, such as "List of Text", or "List of Dish" for a template.
 */
export function buildListName(itemType: ItemType): string {
    if (itemType === "mixed") {
        return "Mixed list";
    }
    const itemName = typeof itemType === "string" ? getFieldTypeLook(itemType).label : itemType.name;
    return `List of ${itemName}`;
}

/**
 * List made of a value.
 *
 * @param value - Value that becomes the first item, or a list whose items are converted.
 * @param itemType - Type of the items.
 * @returns List, null when the change would lose data.
 */
export function convertToList(value: JsonValue, itemType: ItemType): ListValue | null {
    const list = value.kind === "list" ? value : convertValue(value, "list");
    if (list?.kind !== "list") {
        return null;
    }
    const items = [];
    for (const item of list.items) {
        const newValue = convertItem(item.value, itemType);
        if (newValue === null) {
            return null;
        }
        items.push({ ...item, value: newValue });
    }
    return { ...list, items };
}

/**
 * Number of items that lose data when a list changes its item type.
 *
 * @param content - Values and settings.
 * @param listId - Id of the list.
 * @param itemType - Type to change to.
 * @returns Number of items, those of the lists that share its settings included.
 */
export function countItemLosses(content: Content, listId: number, itemType: ItemType): number {
    return findItems(content, listId).filter((item) => convertItem(item, itemType) === null).length;
}

/**
 * Document with every item of a list turned into one type. An item that cannot be converted starts blank, or as a copy
 * of the template. In a mixed list, every item keeps its type and its settings.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param itemType - Type to change to.
 * @returns New document.
 */
export function changeItemType(document: JastriDocument, listId: number, itemType: ItemType): JastriDocument {
    const itemKind = getItemKind(itemType);
    if (itemKind === "mixed") {
        return makeMixedList(document, listId);
    }
    if (typeof itemType !== "string") {
        return retypeItems(document, listId, itemType, (value) => {
            return convertItem(value, itemType) ?? copyValue(itemType.value);
        });
    }
    const retyped = retypeItems(document, listId, itemKind, (value) => {
        return convertItem(value, itemType) ?? buildFirstValue(itemKind);
    });
    return setItemType(retyped, listId, itemType);
}

/**
 * Document with the item type of a list set. No value changes, so the items have to fit already.
 *
 * @param document - Document to edit.
 * @param listId - Id of the list.
 * @param itemType - Type of the items.
 * @returns New document, or the same document when the list has the type already.
 */
export function setItemType(document: JastriDocument, listId: number, itemType: ItemType): JastriDocument {
    if (itemType === "mixed") {
        return makeMixedList(document, listId);
    }
    if (typeof itemType !== "string") {
        return retypeItems(document, listId, itemType, (value) => value);
    }
    const { kind } = getFieldTypeLook(itemType);
    const isFollowing = kind !== "null" && resolveShape(document, listId).itemTemplateKey !== undefined;
    // the items keep a copy of the settings
    const loose = isFollowing ? retypeItems(document, listId, kind, (value) => value) : document;
    const changed = changeSettings(loose, listId, { itemKind: getItemKind(itemType) });
    if (!needsTypeSettings(itemType, resolveShape(changed, listId).items ?? EMPTY_SHAPE)) {
        return changed;
    }
    return changeItemSettings(changed, listId, buildTypeSettings(itemType, findItems(changed, listId)));
}

// null when the item would lose data
function convertItem(value: JsonValue, itemType: ItemType): JsonValue | null {
    if (itemType === "mixed" || fitsItemKind(value.kind, getItemKind(itemType))) {
        return value;
    }
    if (typeof itemType === "string") {
        return convertValue(value, itemType);
    }
    const converted = convertValue(value, itemType.value.kind);
    const isEmpty =
        (converted?.kind === "object" && converted.fields.length === 0) ||
        (converted?.kind === "list" && converted.items.length === 0);
    return isEmpty ? copyValue(itemType.value) : converted;
}
