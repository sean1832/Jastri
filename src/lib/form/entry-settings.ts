import { checkItemKind, isComparable } from "../document/checks";
import { isFillable } from "../document/copy-fields";
import { findExtraFields } from "../document/extra-fields";
import { fitsItemKind } from "../document/item-kind";
import { EMPTY_SHAPE, pickFieldSettings } from "../document/shape";
import type { FieldSettings, Shape } from "../document/shape";
import { findItemTemplate, findOwnTemplate, resolveItemShape } from "../document/template";
import type { Template } from "../document/template";
import type { Entry, ListValue, ObjectValue } from "../document/value";
import { getFieldType } from "./field-types";
import type { FieldType } from "./field-types";
import { getItemKind, getItemType } from "./item-type";
import type { ItemType } from "./item-type";

/** An object or list, with all that tells the settings and templates of its entries. */
export interface EntryHolder {
    readonly container: ObjectValue | ListValue;
    /** Settings of the object or list. */
    readonly shape: Shape;
    /** Type of the items of a list. Undefined for an object, and for a list that has none yet. */
    readonly listType?: ItemType;
    /** Template that the items of a list follow. Undefined for none and for an object. */
    readonly itemTemplate?: Template;
    /** Object of a template that stands for the object. Undefined for one that follows none and for a list. */
    readonly templateObject?: ObjectValue;
    /** Name of the template that holds that object. */
    readonly templateName?: string;
    /** Whether the fields of the object can be unique. Undefined for no and for a list. */
    readonly takesUnique?: boolean;
    /** Templates of the file. */
    readonly templates: readonly Template[];
    /** Settings of the items of mixed lists, by the id of the item. */
    readonly itemShapes: ReadonlyMap<number, Shape>;
}

/**
 * Settings of an entry. Those of a value that follows a template are in the template.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Shape, empty without settings.
 */
export function resolveEntryShape(holder: EntryHolder, entry: Entry): Shape {
    const ownShape = getOwnShape(holder, entry);
    return findOwnTemplate(holder.templates, ownShape, entry.value)?.shape ?? ownShape;
}

/**
 * Field type of the value in an entry.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Type, number for a cleared number with a limit or in a list of numbers.
 */
export function findEntryType(holder: EntryHolder, entry: Entry): FieldType {
    if (entry.value.kind === "null" && holder.listType === "number") {
        return "number";
    }
    return getFieldType(entry.value, resolveEntryShape(holder, entry));
}

/**
 * Type that the list gives to its items, so that none of them has one of its own.
 *
 * @param holder - Object or list to look at.
 * @returns Item type. Undefined for an object, a mixed list, and a list that has no item type yet.
 */
export function findSharedType({ listType }: EntryHolder): Exclude<ItemType, "mixed"> | undefined {
    return listType === "mixed" ? undefined : listType;
}

/**
 * Whether the row of an entry offers to change its type.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns False for an item that has the type of its list. True for null and for an item of another kind, which the user
 * may turn into that type.
 */
export function hasTypeButton(holder: EntryHolder, entry: Entry): boolean {
    const sharedType = findSharedType(holder);
    if (sharedType === undefined) {
        return true;
    }
    return findEntryType(holder, entry) === "null" || !fitsItemKind(entry.value.kind, getItemKind(sharedType));
}

/**
 * Settings of a field itself, such as its description. They belong to the field, also when its value follows a template.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Settings of the field, without a "Unique" that has no effect there. `EMPTY_SHAPE` for none and for an item.
 */
export function findFieldSettings(holder: EntryHolder, entry: Entry): FieldSettings {
    if (!("key" in entry)) {
        return EMPTY_SHAPE;
    }
    const ownShape = getOwnShape(holder, entry);
    if (holder.takesUnique && isComparable(entry.value)) {
        return pickFieldSettings(ownShape);
    }
    return pickFieldSettings({ ...ownShape, isUnique: undefined });
}

/**
 * Template that an entry follows, on its own or through its list.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Template, undefined for none.
 */
export function findEntryTemplate(holder: EntryHolder, entry: Entry): Template | undefined {
    const { itemTemplate, templates } = holder;
    if (itemTemplate !== undefined) {
        return itemTemplate.value.kind === entry.value.kind ? itemTemplate : undefined;
    }
    return findOwnTemplate(templates, getOwnShape(holder, entry), entry.value);
}

function getOwnShape({ shape, listType, templates, itemShapes }: EntryHolder, entry: Entry): Shape {
    if ("key" in entry) {
        return shape.fields?.get(entry.key) ?? EMPTY_SHAPE;
    }
    const ownShape = listType === "mixed" ? itemShapes.get(entry.value.id) : undefined;
    return ownShape ?? resolveItemShape(templates, shape);
}

/**
 * Whether the template of an object does not have a field.
 *
 * @param holder - Object that holds the field, or a list.
 * @param entry - Field to look at.
 * @returns True for an extra field. False for an item, and in an object that follows no template.
 */
export function isExtraField({ templateObject }: EntryHolder, entry: Entry): boolean {
    return "key" in entry && templateObject?.fields.every((field) => field.key !== entry.key) === true;
}

/**
 * Object of a template that stands for the value of an entry.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Object, undefined for one that follows no template and for any other value.
 */
export function findEntryTemplateObject(holder: EntryHolder, entry: Entry): ObjectValue | undefined {
    const value = findEntryTemplate(holder, entry)?.value ?? findTemplateField(holder, entry)?.value;
    return value?.kind === "object" ? value : undefined;
}

function findTemplateField({ templateObject }: EntryHolder, entry: Entry): Entry | undefined {
    return "key" in entry ? templateObject?.fields.find((field) => field.key === entry.key) : undefined;
}

/**
 * Name of the button that adds the extra fields of an object to its template.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Name such as "Update Dish", undefined without extra fields.
 */
export function findUpdateLabel(holder: EntryHolder, entry: Entry): string | undefined {
    const { value } = entry;
    const template = findEntryTemplate(holder, entry);
    if (value.kind !== "object" || template === undefined) {
        return undefined;
    }
    return findExtraFields(value, template, holder.templates).length === 0 ? undefined : `Update ${template.name}`;
}

/**
 * Name of the menu entry that edits a field in every copy of its template.
 *
 * @param holder - Object that holds the field, or a list.
 * @param entry - Field to look at.
 * @returns Name such as "Edit in every Dish...". Undefined for a field that one box cannot hold, for one with a formula,
 * and outside a template.
 */
export function findCopiesLabel(holder: EntryHolder, entry: Entry): string | undefined {
    const templateField = findTemplateField(holder, entry);
    if (holder.templateName === undefined || templateField === undefined || !isFillable(templateField.value)) {
        return undefined;
    }
    if (resolveEntryShape(holder, entry).formula !== undefined) {
        return undefined;
    }
    return `Edit in every ${holder.templateName}...`;
}

/**
 * Template that the menu of an entry opens.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Template that the value follows, else the one that its items follow. Undefined for none.
 */
export function findLinkedTemplate(holder: EntryHolder, entry: Entry): Template | undefined {
    const template = findEntryTemplate(holder, entry);
    return template ?? findItemTemplate(holder.templates, resolveEntryShape(holder, entry));
}

/**
 * Item type of the list in an entry.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @returns Item type. Undefined for a list that has none yet, and for anything but a list.
 */
export function findInnerType(holder: EntryHolder, entry: Entry): ItemType | undefined {
    const { value } = entry;
    return value.kind === "list" ? getItemType(value, resolveEntryShape(holder, entry), holder.templates) : undefined;
}

/**
 * What is wrong with the type of an item.
 *
 * @param holder - Object or list that holds the entry.
 * @param entry - Entry to look at.
 * @param index - Place in the object or list, from 0.
 * @returns Message, null for an item that fits and for a field.
 */
export function findTypeProblem(
    { container, shape, templates }: EntryHolder,
    entry: Entry,
    index: number,
): string | null {
    if (container.kind !== "list") {
        return null;
    }
    return checkItemKind(entry.value, shape, templates, `Item ${index + 1}`)?.message ?? null;
}
