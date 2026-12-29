import BracketsIcon from "@lucide/svelte/icons/brackets";
import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
import ShapesIcon from "@lucide/svelte/icons/shapes";
import type { MenuGroups, MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { GroupValue, JsonValue, ListValue } from "../document/value";
import { FIELD_TYPES, convertValue, getFieldType, getFieldTypeLook, needsTypeSettings } from "./field-types";
import type { FieldType, FieldTypeLook } from "./field-types";
import { convertToList, getItemType } from "./item-type";
import type { ItemType } from "./item-type";

type TypeEntry = MenuItem | Submenu;

/** Receives the picked type. The item type is undefined for anything but a list, and for a list that keeps its own. */
type OnPick = (type: FieldType, itemType?: ItemType) => void;

const SHARED_HINT = "Applies to every item";
const MIXED_HINT = "Makes a mixed list";

/**
 * Menu entries that change the type of a value.
 *
 * @param value - Value to change.
 * @param shape - Settings of its place.
 * @param isShared - Whether other values share its settings, as in a list of one type.
 * @param isAsking - Whether the user is asked later how far the change goes, as for an item of a list of one type.
 * @param onConvert - Receives the picked type.
 * @returns One entry for every other type, with a warning where the change loses data. Text holds the text types, and
 * List the item types.
 */
export function buildTypeItems(
    value: JsonValue,
    shape: Shape,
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
    // a new list among others takes their item type, and a template sets its own
    const hasOwnItemType = value.kind === "list" ? shape.itemTemplateKey === undefined : !isShared;
    const itemTypes = hasOwnItemType
        ? buildItemTypeItems(value, shape, isShared, (itemType) => onConvert("list", itemType))
        : undefined;
    return buildEntries(getFieldType(value, shape), buildItem, itemTypes);
}

/**
 * Menu entries that change the item type of a list, or that make a list with that item type.
 *
 * @param value - List to change, or the value that becomes a list.
 * @param shape - Settings of its place.
 * @param isShared - Whether other lists share its settings, as in a list of one type.
 * @param onPick - Receives the picked item type.
 * @returns One entry for every other item type, with a warning where the change loses data.
 */
export function buildItemTypeItems(
    value: JsonValue,
    shape: Shape,
    isShared: boolean,
    onPick: (itemType: ItemType) => void,
): MenuGroups {
    const currentType = value.kind === "list" ? getItemType(value, shape) : undefined;
    const hint = isShared ? SHARED_HINT : undefined;
    return buildItemTypeEntries(currentType, hint, onPick, (itemType) => convertToList(value, itemType) === null);
}

/**
 * Menu entries that add a value to a group or list.
 *
 * @param container - Group or list to add to.
 * @param shape - Settings of the group or list.
 * @param itemTemplate - Template that the list follows. Undefined for none.
 * @param lastShape - Settings of the last item of a list. Not used for a group.
 * @param onAdd - Receives the picked type or template.
 * @returns Entries for every type, in groups. The template, the item type of the list, or the type of the last item of a
 * mixed list comes first.
 */
export function buildAddItems(
    container: GroupValue | ListValue,
    shape: Shape,
    itemTemplate: Template | undefined,
    lastShape: Shape,
    onAdd: (type: FieldType | Template, itemType?: ItemType) => void,
): MenuGroups {
    if (container.kind === "group") {
        const buildField = ({ type, label, icon }: FieldTypeLook): MenuItem => {
            const itemType = type === "list" ? "mixed" : undefined;
            return { label, icon, onSelect: () => onAdd(type, itemType) };
        };
        const itemTypes = buildItemTypeEntries(
            undefined,
            undefined,
            (itemType) => onAdd("list", itemType),
            () => false,
        );
        return [buildEntries(undefined, buildField, itemTypes)];
    }

    if (itemTemplate !== undefined) {
        const templateItem: MenuItem = {
            label: itemTemplate.name,
            icon: LayoutTemplateIcon,
            onSelect: () => onAdd(itemTemplate),
        };
        return [[templateItem], buildEntries(undefined, buildItemEntryBuilder(itemTemplate.shape, onAdd))];
    }

    const buildItem = ({ type, label, icon }: FieldTypeLook): MenuItem => {
        return { label, icon, onSelect: () => onAdd(type) };
    };
    const itemType = getItemType(container, shape);
    if (itemType !== "mixed") {
        const { label, icon } = getFieldTypeLook(itemType);
        const buildOtherItem = (look: FieldTypeLook): MenuItem => {
            return { ...buildItem(look), hint: look.type === "null" ? undefined : MIXED_HINT };
        };
        const otherTypes: Submenu = {
            label: "Other type",
            icon: ShapesIcon,
            groups: [buildEntries(itemType, buildOtherItem)],
        };
        return [[{ label, icon, onSelect: () => onAdd(itemType) }], [otherTypes]];
    }

    const lastValue = container.items.at(-1)?.value;
    if (lastValue === undefined) {
        return [buildEntries(undefined, buildItem)];
    }
    const lastType = getFieldType(lastValue, lastShape);
    const lastItem = { ...buildItem(getFieldTypeLook(lastType)), hint: "Same as last" };
    if (getFieldTypeLook(lastType).textType !== undefined) {
        return [[lastItem], buildEntries(lastType, buildItem)];
    }
    const entries = buildEntries(undefined, buildItem);
    const isLast = ({ label }: TypeEntry): boolean => label === lastItem.label;
    const lastEntries = entries.filter(isLast).map((entry) => ({ ...entry, hint: lastItem.hint }));
    return [lastEntries, entries.filter((entry) => !isLast(entry))];
}

function buildItemEntryBuilder(itemShape: Shape, onAdd: (type: FieldType) => void): (look: FieldTypeLook) => MenuItem {
    return ({ type, label, icon }) => {
        const hint = needsTypeSettings(type, itemShape) ? SHARED_HINT : undefined;
        return { label, icon, hint, onSelect: () => onAdd(type) };
    };
}

function buildItemTypeEntries(
    currentType: ItemType | undefined,
    hint: string | undefined,
    onPick: (itemType: ItemType) => void,
    losesData: (itemType: ItemType) => boolean,
): MenuGroups {
    const buildItem = (itemType: ItemType, { label, icon }: Pick<MenuItem, "label" | "icon">): MenuItem => {
        const warning = losesData(itemType) ? "Loses data" : undefined;
        return { label, icon, hint, warning, onSelect: () => onPick(itemType) };
    };
    const looks = FIELD_TYPES.filter(({ type }) => type !== "null"); // a list of nothing
    const entries = buildEntries(
        currentType === "mixed" ? undefined : currentType,
        (look) => buildItem(look.type === "null" ? "mixed" : look.type, look),
        undefined,
        looks,
    );
    if (currentType === "mixed") {
        return [entries];
    }
    return [[buildItem("mixed", { label: "Mixed", icon: BracketsIcon })], entries];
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
