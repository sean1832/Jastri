import ListIcon from "@lucide/svelte/icons/list";
import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
import ShapesIcon from "@lucide/svelte/icons/shapes";
import type { MenuGroups, MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import { canStartItem } from "../document/lock";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { JsonValue, ListValue, ObjectValue } from "../document/value";
import { FIELD_TYPES, convertValue, getFieldType, getFieldTypeLook, needsTypeSettings } from "./field-types";
import type { FieldType, FieldTypeLook } from "./field-types";
import { convertToList, getItemType } from "./item-type";
import type { ItemType } from "./item-type";

type TypeEntry = MenuItem | Submenu;

/** Receives the picked type. The item type is undefined for anything but a list, and for a list that keeps its own. */
type OnPick = (type: FieldType, itemType?: ItemType) => void;

const SHARED_HINT = "Applies to every item";
const MIXED_HINT = "Makes a mixed list";

/** Item beside the place of a new one in a mixed list. */
export interface NeighborItem {
    readonly type: FieldType;
    /** Template that it follows. Undefined for none. */
    readonly template?: Template;
    /** Where it is from the new item. "last" for the item above the Add button. */
    readonly position: "last" | "above" | "below";
}

/**
 * Menu entries that change the type of a value.
 *
 * @param value - Value to change.
 * @param shape - Settings of its place.
 * @param templates - Templates of the file.
 * @param isShared - Whether other values share its settings, as in a list of one type.
 * @param isAsking - Whether the user is asked later how far the change goes, as for an item of a list of one type.
 * @param onConvert - Receives the picked type.
 * @returns One entry for every other type, with a warning where the change loses data. Text holds the text types, and
 * List the item types.
 */
export function buildTypeItems(
    value: JsonValue,
    shape: Shape,
    templates: readonly Template[],
    isShared: boolean,
    isAsking: boolean,
    onConvert: OnPick,
): TypeEntry[] {
    const buildItem = ({ type, label, icon }: FieldTypeLook): MenuItem => {
        const hint = isShared && !isAsking && needsTypeSettings(type, shape) ? SHARED_HINT : undefined;
        const warning = convertValue(value, type) === null ? "Loses data" : undefined;
        const itemType = type === "list" && !isShared ? "mixed" : undefined;
        return { label, icon, hint, warning, onSelect: () => onConvert(type, itemType) };
    };
    // a new list among others takes their item type
    const hasOwnItemType = value.kind === "list" || !isShared;
    const itemTypes = hasOwnItemType
        ? buildItemTypeItems(value, shape, templates, isShared, (itemType) => onConvert("list", itemType))
        : undefined;
    return buildEntries(getFieldType(value, shape), buildItem, itemTypes);
}

/**
 * Menu entries that change the item type of a list, or that make a list with that item type.
 *
 * @param value - List to change, or the value that becomes a list.
 * @param shape - Settings of its place.
 * @param templates - Templates of the file.
 * @param isShared - Whether other lists share its settings, as in a list of one type.
 * @param onPick - Receives the picked item type.
 * @returns One entry for every other item type, with a warning where the change loses data. One entry holds the
 * templates.
 */
export function buildItemTypeItems(
    value: JsonValue,
    shape: Shape,
    templates: readonly Template[],
    isShared: boolean,
    onPick: (itemType: ItemType) => void,
): MenuGroups {
    const currentType = value.kind === "list" ? getItemType(value, shape, templates) : undefined;
    return buildItemTypeEntries(currentType, templates, (itemType, look) => {
        const hint = isShared ? SHARED_HINT : undefined;
        const warning = convertToList(value, itemType) === null ? "Loses data" : undefined;
        return { ...look, hint, warning, onSelect: () => onPick(itemType) };
    });
}

/**
 * Menu entries that add a value to an object or list.
 *
 * @param container - Object or list to add to.
 * @param shape - Settings of the object or list.
 * @param templates - Templates of the file.
 * @param neighbor - Item beside the new one in a mixed list. Undefined for an empty list and for an object.
 * @param onAdd - Receives the picked type or template.
 * @returns Entries for every type, in groups, and one that holds the templates. The item type of the list, or the type
 * of the neighbor in a mixed list, comes first.
 */
export function buildAddItems(
    container: ObjectValue | ListValue,
    shape: Shape,
    templates: readonly Template[],
    neighbor: NeighborItem | undefined,
    onAdd: (type: FieldType | Template, itemType?: ItemType) => void,
): MenuGroups {
    const buildItem = ({ type, label, icon }: FieldTypeLook): MenuItem => {
        const itemType = container.kind === "object" && type === "list" ? "mixed" : undefined;
        return { label, icon, onSelect: () => onAdd(type, itemType) };
    };
    const templateItems = templates.map((template): MenuItem => {
        return { ...getTemplateLook(template), onSelect: () => onAdd(template) };
    });
    if (container.kind === "object") {
        const itemTypes = buildItemTypeEntries(undefined, templates, (itemType, look) => {
            return { ...look, onSelect: () => onAdd("list", itemType) };
        });
        return dropEmptyGroups([buildEntries(undefined, buildItem, itemTypes), buildTemplateEntry(templateItems)]);
    }

    const itemType = getItemType(container, shape, templates);
    if (itemType !== "mixed") {
        const isTemplate = typeof itemType !== "string";
        const look = isTemplate ? getTemplateLook(itemType) : getFieldTypeLook(itemType);
        const buildOtherItem = (otherLook: FieldTypeLook): MenuItem => {
            return { ...buildItem(otherLook), hint: otherLook.type === "null" ? undefined : MIXED_HINT };
        };
        const otherTemplates = templateItems.filter((_, index) => templates[index] !== itemType);
        const otherTypes: Submenu = {
            label: "Other type",
            icon: ShapesIcon,
            groups: dropEmptyGroups([
                buildEntries(isTemplate ? itemType.value.kind : itemType, buildOtherItem),
                buildTemplateEntry(otherTemplates.map((item) => ({ ...item, hint: MIXED_HINT }))),
            ]),
        };
        return [[{ label: look.label, icon: look.icon, onSelect: () => onAdd(itemType) }], [otherTypes]];
    }

    if (neighbor === undefined) {
        return dropEmptyGroups([buildEntries(undefined, buildItem), buildTemplateEntry(templateItems)]);
    }
    const { type: neighborType, template: neighborTemplate } = neighbor;
    const sameHint = `Same as ${neighbor.position}`;
    if (neighborTemplate !== undefined) {
        const sameTemplateItem = { ...templateItems[templates.indexOf(neighborTemplate)], hint: sameHint };
        const otherTemplates = templateItems.filter((_, index) => templates[index] !== neighborTemplate);
        return dropEmptyGroups([
            [sameTemplateItem],
            buildEntries(undefined, buildItem),
            buildTemplateEntry(otherTemplates),
        ]);
    }
    const sameItem = { ...buildItem(getFieldTypeLook(neighborType)), hint: sameHint };
    if (getFieldTypeLook(neighborType).textType !== undefined) {
        return dropEmptyGroups([[sameItem], buildEntries(neighborType, buildItem), buildTemplateEntry(templateItems)]);
    }
    const entries = buildEntries(undefined, buildItem);
    const isSame = ({ label }: TypeEntry): boolean => label === sameItem.label;
    const sameEntries = entries.filter(isSame).map((entry) => ({ ...entry, hint: sameHint }));
    const otherEntries = entries.filter((entry) => !isSame(entry));
    return dropEmptyGroups([sameEntries, otherEntries, buildTemplateEntry(templateItems)]);
}

/**
 * Menu entries that add a value while the structure is locked.
 *
 * @param container - Object or list to add to.
 * @param shape - Settings of the object or list.
 * @param templates - Templates of the file.
 * @param onAdd - Receives the item type of the list.
 * @returns One entry for the item type of the list. None where a new item could not be filled in, and for an object.
 */
export function buildLockedAddItems(
    container: ObjectValue | ListValue,
    shape: Shape,
    templates: readonly Template[],
    onAdd: (type: FieldType | Template) => void,
): MenuGroups {
    if (container.kind === "object" || !canStartItem(container, shape, templates)) {
        return [];
    }
    const itemType = getItemType(container, shape, templates);
    if (itemType === "mixed") {
        return [];
    }
    const { label, icon } = typeof itemType === "string" ? getFieldTypeLook(itemType) : getTemplateLook(itemType);
    return [[{ label, icon, onSelect: () => onAdd(itemType) }]];
}

/** Name and icon of a type in a menu. */
type EntryLook = Pick<MenuItem, "label" | "icon">;

function getTemplateLook({ name }: Template): EntryLook {
    return { label: name, icon: LayoutTemplateIcon };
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

// every item type but the current one
function buildItemTypeEntries(
    currentType: ItemType | undefined,
    templates: readonly Template[],
    buildItem: (itemType: ItemType, look: EntryLook) => MenuItem,
): MenuGroups {
    const mixedItems = currentType === "mixed" ? [] : [buildItem("mixed", { label: "Mixed", icon: ListIcon })];
    const isFieldType = typeof currentType === "string" && currentType !== "mixed";
    const typeEntries = buildEntries(
        isFieldType ? currentType : undefined,
        ({ type, label, icon }) => buildItem(type === "null" ? "mixed" : type, { label, icon }),
        undefined,
        FIELD_TYPES.filter(({ type }) => type !== "null"), // a list of nothing
    );
    const otherTemplates = templates.filter((template) => template !== currentType);
    const templateItems = otherTemplates.map((template) => buildItem(template, getTemplateLook(template)));
    return dropEmptyGroups([mixedItems, typeEntries, buildTemplateEntry(templateItems)]);
}

// one entry per kind of JSON. The text types lie under Text, the item types under List
function buildEntries(
    currentType: FieldType | undefined,
    buildItem: (look: FieldTypeLook) => MenuItem,
    itemTypes?: MenuGroups,
    looks: readonly FieldTypeLook[] = FIELD_TYPES,
): TypeEntry[] {
    const textTypes = looks.filter(({ type, textType }) => textType !== undefined && type !== currentType);
    const textTypeItems = textTypes.map((look) => buildItem(look));

    const entries: TypeEntry[] = [];
    for (const look of looks) {
        const isCurrent = look.type === currentType;
        if (look.textType !== undefined) {
            continue; // under Text
        }
        const groups = look.type === "text" ? [textTypeItems] : itemTypes;
        if (groups !== undefined && (look.type === "text" || look.type === "list")) {
            const { label, icon, hint, warning, onSelect } = buildItem(look);
            // the current type is no action, it only opens its items
            const action = isCurrent ? {} : { hint, warning, onSelect };
            entries.push({ label, icon, groups, ...action });
            continue;
        }
        if (!isCurrent) {
            entries.push(buildItem(look));
        }
    }
    return entries;
}
