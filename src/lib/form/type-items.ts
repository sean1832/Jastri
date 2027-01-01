import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
import ListIcon from "@lucide/svelte/icons/list";
import ShapesIcon from "@lucide/svelte/icons/shapes";
import type { MenuGroups, MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { JsonValue, ListValue, ObjectValue } from "../document/value";
import { FIELD_TYPES, convertValue, getFieldType, getFieldTypeLook, needsTypeSettings } from "./field-types";
import type { FieldType, FieldTypeLook } from "./field-types";
import { convertItem, countItemLosses, getItemType, getItemTypeName } from "./item-type";
import type { ItemType } from "./item-type";

type TypeEntry = MenuItem | Submenu;

/** Receives the picked type or template, and the item type that it gives to a list without one. */
type OnAdd = (type: FieldType | Template, itemType?: ItemType) => void;

const SHARED_HINT = "Applies to every item";
const MIXED_HINT = "Any type";

/** Item beside the place of a new one in a mixed list. */
export interface NeighborItem {
    readonly type: FieldType;
    /** Template that it follows. Undefined for none. */
    readonly template?: Template;
    /** Where it is from the new item. "last" for the item above the Add button. */
    readonly position: "last" | "above" | "below";
}

/** A list, with all that the menu of its item types shows. */
export interface ItemTypeChoice {
    /** Undefined for a list that has none yet. */
    readonly currentType: ItemType | undefined;
    /** Items that change with the type. */
    readonly items: readonly JsonValue[];
    /** Templates of the file. */
    readonly templates: readonly Template[];
    /** Whether other lists share the item type, as in a list of one type. */
    readonly isShared: boolean;
}

/**
 * Menu entries that change the type of a value.
 *
 * @param value - Value to change.
 * @param shape - Settings of its place.
 * @param isShared - Whether other values share its settings, as in a list of one type.
 * @param onConvert - Receives the picked type.
 * @returns One entry for every other type, with a warning where the change loses data. Text holds the text types.
 */
export function buildTypeItems(
    value: JsonValue,
    shape: Shape,
    isShared: boolean,
    onConvert: (type: FieldType) => void,
): TypeEntry[] {
    const currentType = getFieldType(value, shape);
    const looks = FIELD_TYPES.filter(({ type }) => type !== currentType || type === "text");
    const entries = buildEntries(looks, ({ type, label, icon }) => {
        const hint = isShared && needsTypeSettings(type, shape) ? SHARED_HINT : undefined;
        const warning = convertValue(value, type) === null ? "Loses data" : undefined;
        return { label, icon, hint, warning, onSelect: () => onConvert(type) };
    });
    // the current type is no action, it only opens its items
    return entries.map((entry) =>
        currentType === "text" && "groups" in entry ? { ...entry, onSelect: undefined } : entry,
    );
}

/**
 * Menu entries that change the item type of a list.
 *
 * @param choice - List to change.
 * @param onPick - Receives the picked item type, also when it is the current one.
 * @returns One entry for every item type, with a mark on the current one and a warning where items lose data. Mixed
 * comes last.
 */
export function buildItemTypeItems(
    { currentType, items, templates, isShared }: ItemTypeChoice,
    onPick: (itemType: ItemType) => void,
): MenuGroups {
    const buildItem = (itemType: ItemType, label: string, icon: MenuItem["icon"], note?: string): MenuItem => {
        const lossCount = countItemLosses(items, itemType);
        return {
            label,
            icon,
            hint: isShared ? SHARED_HINT : note,
            warning: lossCount === 0 ? undefined : `Loses ${lossCount} of ${items.length}`,
            isChecked: itemType === currentType,
            onSelect: () => onPick(itemType),
        };
    };
    const typeEntries = buildEntries(ITEM_LOOKS, ({ type, label, icon }) => buildItem(type, label, icon));
    const isTextType = ITEM_LOOKS.some(({ type, textType }) => textType !== undefined && type === currentType);
    const templateItems = templates.map((template) => buildItem(template, template.name, LayoutTemplateIcon));
    const isTemplate = currentType !== undefined && typeof currentType !== "string";
    // the mark on a type inside an entry does not show until it opens
    const currentName = currentType === undefined ? undefined : getItemTypeName(currentType);
    return dropEmptyGroups([
        typeEntries.map((entry) => ("groups" in entry && isTextType ? { ...entry, hint: currentName } : entry)),
        buildTemplateEntry(templateItems).map((entry) => (isTemplate ? { ...entry, hint: currentName } : entry)),
        [buildItem("mixed", "Mixed", ShapesIcon, MIXED_HINT)],
    ]);
}

/**
 * Menu entries for an item that is not of the type of its list, or null.
 *
 * @param value - Value of the item.
 * @param itemType - Type of the items, not mixed.
 * @param onFit - Turn the item into that type.
 * @param onMix - Make the list mixed.
 * @returns Entries. A null only turns into the type, as it fits in any list.
 */
export function buildMisfitItems(
    value: JsonValue,
    itemType: Exclude<ItemType, "mixed">,
    onFit: () => void,
    onMix: () => void,
): MenuItem[] {
    const { label, icon } = typeof itemType === "string" ? getFieldTypeLook(itemType) : getTemplateLook(itemType);
    const warning = convertItem(value, itemType) === null ? "Loses data" : undefined;
    const fit: MenuItem = { label: `Change to ${label}`, icon, warning, onSelect: onFit };
    return value.kind === "null" ? [fit] : [fit, { label: "Make the list mixed", icon: ShapesIcon, onSelect: onMix }];
}

/**
 * Menu entries that add a value to an object, to a mixed list, or to a list without an item type yet.
 *
 * @param container - Object or list to add to.
 * @param shape - Settings of the object or list.
 * @param templates - Templates of the file.
 * @param neighbor - Item beside the new one in a mixed list. Undefined for an object and for a list without an item type.
 * @param onAdd - Receives the picked type or template.
 * @returns Entries for every type, in groups, and one that holds the templates. The type of the neighbor comes first in a
 * mixed list. In a list without an item type, the picked one becomes the item type, and Mixed holds the types again.
 */
export function buildAddItems(
    container: ObjectValue | ListValue,
    shape: Shape,
    templates: readonly Template[],
    neighbor: NeighborItem | undefined,
    onAdd: OnAdd,
): MenuGroups {
    const allItems = buildNewValueItems(FIELD_TYPES, templates, (type) => onAdd(type));
    if (container.kind === "object") {
        return allItems;
    }
    if (getItemType(container, shape, templates) === undefined) {
        const mixed: Submenu = {
            label: "Mixed",
            icon: ShapesIcon,
            hint: MIXED_HINT,
            groups: buildNewValueItems(FIELD_TYPES, templates, (type) => onAdd(type, "mixed")),
        };
        const startItems = buildNewValueItems(ITEM_LOOKS, templates, (type) => onAdd(type, type));
        return [...startItems, [mixed]];
    }
    if (neighbor === undefined) {
        return allItems;
    }

    const sameHint = `Same as ${neighbor.position}`;
    const { type: neighborType, template: neighborTemplate } = neighbor;
    if (neighborTemplate !== undefined) {
        const same = { ...getTemplateLook(neighborTemplate), hint: sameHint, onSelect: () => onAdd(neighborTemplate) };
        const others = templates.filter((template) => template !== neighborTemplate);
        return [[same], ...buildNewValueItems(FIELD_TYPES, others, (type) => onAdd(type))];
    }
    const { label, icon, textType } = getFieldTypeLook(neighborType);
    if (textType !== undefined) {
        const same = { label, icon, hint: sameHint, onSelect: () => onAdd(neighborType) };
        const others = FIELD_TYPES.filter(({ type }) => type !== neighborType);
        return [[same], ...buildNewValueItems(others, templates, (type) => onAdd(type))];
    }
    const [typeEntries, ...templateGroups] = allItems;
    const sameEntries = typeEntries.filter((entry) => entry.label === label);
    return dropEmptyGroups([
        sameEntries.map((entry) => ({ ...entry, hint: sameHint })),
        typeEntries.filter((entry) => entry.label !== label),
        ...templateGroups,
    ]);
}

// ============ entries ============

// a list of nothing has no use
const ITEM_LOOKS = FIELD_TYPES.filter((look): look is FieldTypeLook & { type: Exclude<FieldType, "null"> } => {
    return look.type !== "null";
});

/** Name and icon of a type in a menu. */
type EntryLook = Pick<MenuItem, "label" | "icon">;

function getTemplateLook({ name }: Template): EntryLook {
    return { label: name, icon: LayoutTemplateIcon };
}

function buildNewValueItems<Look extends FieldTypeLook>(
    looks: readonly Look[],
    templates: readonly Template[],
    onPick: (type: Look["type"] | Template) => void,
): MenuGroups {
    const typeEntries = buildEntries(looks, ({ type, label, icon }) => {
        return { label, icon, onSelect: () => onPick(type) };
    });
    const templateItems = templates.map((template) => {
        return { ...getTemplateLook(template), onSelect: () => onPick(template) };
    });
    return dropEmptyGroups([typeEntries, buildTemplateEntry(templateItems)]);
}

// one entry however many templates there are, so the menu stays short. None without templates
function buildTemplateEntry(templateItems: readonly MenuItem[]): Submenu[] {
    if (templateItems.length === 0) {
        return [];
    }
    return [{ label: "Templates", icon: LayoutTemplateIcon, groups: [templateItems] }];
}

// a menu draws a line around each group
function dropEmptyGroups(groups: MenuGroups): MenuGroups {
    return groups.filter((entries) => entries.length > 0);
}

// one entry per kind of JSON, the text types lie under Text
function buildEntries<Look extends FieldTypeLook>(
    looks: readonly Look[],
    buildItem: (look: Look) => MenuItem,
): TypeEntry[] {
    const textTypeItems = looks.filter(({ textType }) => textType !== undefined).map((look) => buildItem(look));
    const kindLooks = looks.filter(({ textType }) => textType === undefined);
    return kindLooks.map((look) => {
        const item = buildItem(look);
        return look.type === "text" ? { ...item, groups: [textTypeItems] } : item;
    });
}
