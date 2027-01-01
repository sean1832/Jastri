import type { JastriDocument } from "../document/document";
import { changeItemSettings, changeSettings, findItems, resolveShape, retypeItems } from "../document/edits";
import { makeMixedList } from "../document/shape-home";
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
 * @returns Type that all items share. Mixed for items that differ. Undefined for a list that has no type yet.
 */
export function getItemType(list: ListValue, listShape: Shape, templates: readonly Template[]): ItemType | undefined {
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
 * @param itemType - Type of the items. Undefined for a list that has none yet.
 * @returns Name on screen, such as "List of Text", or "List of Dish" for a template.
 */
export function buildListName(itemType: ItemType | undefined): string {
    if (itemType === undefined) {
        return "List";
    }
    return itemType === "mixed" ? "Mixed list" : `List of ${getItemTypeName(itemType)}`;
}

/**
 * Name of an item type.
 *
 * @param itemType - Type of the items.
 * @returns Name on screen, such as "Text", or the name of a template.
 */
export function getItemTypeName(itemType: ItemType): string {
    if (itemType === "mixed") {
        return "Mixed";
    }
    return typeof itemType === "string" ? getFieldTypeLook(itemType).label : itemType.name;
}

/**
 * Number of items that lose data when their list changes its item type.
 *
 * @param items - Items to change.
 * @param itemType - Type to change to.
 * @returns Number of items.
 */
export function countItemLosses(items: readonly JsonValue[], itemType: ItemType): number {
    return items.filter((item) => convertItem(item, itemType) === null).length;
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
 * Document with the item type of a list set by its first item.
 *
 * @param document - Document to edit. The list holds the item already.
 * @param listId - Id of the list, which had no item type.
 * @param itemType - Type that the user picked for the items.
 * @returns New document. The same document when another list shares the setting and holds something else.
 */
export function startItemType(document: JastriDocument, listId: number, itemType: ItemType): JastriDocument {
    const itemKind = getItemKind(itemType);
    const isFitting = findItems(document, listId).every(({ kind }) => fitsItemKind(kind, itemKind));
    return isFitting ? setItemType(document, listId, itemType) : document;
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

/**
 * Item blank, or as in a new copy of the template.
 *
 * @param itemType - Type of the item, not mixed.
 * @returns New value.
 */
export function buildBlankItem(itemType: Exclude<ItemType, "mixed">): JsonValue {
    return typeof itemType === "string" ? buildFirstValue(itemType) : copyValue(itemType.value);
}

/**
 * Value as an item of a list.
 *
 * @param value - Value to convert.
 * @param itemType - Type of the items.
 * @returns New value, or the same value when it fits already. Null when it would lose data.
 */
export function convertItem(value: JsonValue, itemType: ItemType): JsonValue | null {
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
