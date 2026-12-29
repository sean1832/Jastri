import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
import type { MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { GroupValue, JsonValue, ListValue } from "../document/value";
import { FIELD_TYPES, convertValue, getFieldType } from "./field-types";
import type { FieldType, FieldTypeLook } from "./field-types";

type TypeEntry = MenuItem | Submenu;

/**
 * Menu entries that change the type of a value.
 *
 * @param value - Value to change.
 * @param shape - Settings of its place, undefined inside a list. The text types are then off.
 * @param onConvert - Receives the picked type.
 * @returns One entry for every other type, with a warning where the change loses data. Text holds the text types.
 */
export function buildTypeItems(
    value: JsonValue,
    shape: Shape | undefined,
    onConvert: (type: FieldType) => void,
): TypeEntry[] {
    const currentType = getFieldType(value, shape);
    const hasShape = shape !== undefined;
    return buildEntries(hasShape, currentType, ({ type, label, icon }) => {
        const warning = convertValue(value, type) === null ? "Loses data" : undefined;
        return { label, icon, warning, onSelect: () => onConvert(type) };
    });
}

/**
 * Menu entries that add a value to a group or list.
 *
 * @param container - Group or list to add to.
 * @param shape - Settings of the group or list, undefined inside a list. The text types are then off.
 * @param itemTemplate - Template that the list follows. Undefined for none.
 * @param onAdd - Receives the picked type or template.
 * @returns Entries for every type, in groups. The template, or the type of the last item of a list, comes first.
 */
export function buildAddItems(
    container: GroupValue | ListValue,
    shape: Shape | undefined,
    itemTemplate: Template | undefined,
    onAdd: (type: FieldType | Template) => void,
): TypeEntry[][] {
    // most lists hold one type
    const isAnyList = container.kind === "list" && itemTemplate === undefined;
    const lastType = isAnyList ? container.items.at(-1)?.value.kind : undefined;
    const hasShape = container.kind === "group" && shape !== undefined;
    const entries = buildEntries(hasShape, undefined, ({ type, label, icon }) => {
        const hint = type === lastType ? "Same as last" : undefined;
        return { label, icon, hint, onSelect: () => onAdd(type) };
    });
    if (itemTemplate !== undefined) {
        const templateItem: MenuItem = {
            label: itemTemplate.name,
            icon: LayoutTemplateIcon,
            onSelect: () => onAdd(itemTemplate),
        };
        return [[templateItem], entries];
    }
    const likelyEntries = entries.filter(({ hint }) => hint !== undefined);
    const otherEntries = entries.filter(({ hint }) => hint === undefined);
    return [likelyEntries, otherEntries].filter((group) => group.length > 0);
}

// one entry per kind of JSON, the text types lie under Text
function buildEntries(
    hasShape: boolean,
    currentType: FieldType | undefined,
    buildItem: (look: FieldTypeLook) => MenuItem,
): TypeEntry[] {
    function buildTextTypeItem(look: FieldTypeLook): MenuItem {
        if (hasShape) {
            return buildItem(look);
        }
        const { label, icon, onSelect } = buildItem(look);
        return { label, icon, hint: "Needs a template", isDisabled: true, onSelect };
    }

    const textTypes = FIELD_TYPES.filter(({ type, textType }) => textType !== undefined && type !== currentType);
    const textTypeItems = textTypes.map((look) => buildTextTypeItem(look));

    const entries: TypeEntry[] = [];
    for (const look of FIELD_TYPES) {
        const isCurrent = look.type === currentType;
        if (look.textType !== undefined) {
            continue; // under Text
        }
        if (look.type === "text") {
            const { label, icon, hint, warning, onSelect } = buildItem(look);
            entries.push({
                label,
                icon,
                hint,
                warning,
                groups: [textTypeItems],
                onSelect: isCurrent ? undefined : onSelect,
            });
            continue;
        }
        if (!isCurrent) {
            entries.push(buildItem(look));
        }
    }
    return entries;
}
