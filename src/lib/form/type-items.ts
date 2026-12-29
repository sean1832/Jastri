import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
import type { MenuItem, Submenu } from "../controls/MenuEntries.svelte";
import type { Shape } from "../document/shape";
import type { Template } from "../document/template";
import type { GroupValue, JsonValue, ListValue } from "../document/value";
import { FIELD_TYPES, convertValue, getFieldType, getFieldTypeLook, needsTypeSettings } from "./field-types";
import type { FieldType, FieldTypeLook } from "./field-types";

type TypeEntry = MenuItem | Submenu;

const SHARED_HINT = "Applies to every item";

/**
 * Menu entries that change the type of a value.
 *
 * @param value - Value to change.
 * @param shape - Settings of its place.
 * @param isShared - Whether the value is inside a list, whose items share their settings.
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
    return buildEntries(currentType, ({ type, label, icon }) => {
        const hint = isShared && needsTypeSettings(type, shape) ? SHARED_HINT : undefined;
        const warning = convertValue(value, type) === null ? "Loses data" : undefined;
        return { label, icon, hint, warning, onSelect: () => onConvert(type) };
    });
}

/**
 * Menu entries that add a value to a group or list.
 *
 * @param container - Group or list to add to.
 * @param itemShape - Settings that the items of the list share. Not used for a group.
 * @param itemTemplate - Template that the list follows. Undefined for none.
 * @param onAdd - Receives the picked type or template.
 * @returns Entries for every type, in groups. The template, or the type of the last item of a list, comes first.
 */
export function buildAddItems(
    container: GroupValue | ListValue,
    itemShape: Shape,
    itemTemplate: Template | undefined,
    onAdd: (type: FieldType | Template) => void,
): TypeEntry[][] {
    const isList = container.kind === "list";
    // most lists hold one type
    const lastValue = isList && itemTemplate === undefined ? container.items.at(-1)?.value : undefined;
    const lastType = lastValue && getFieldType(lastValue, itemShape);

    function buildItem({ type, label, icon }: FieldTypeLook): MenuItem {
        const sharedHint = isList && needsTypeSettings(type, itemShape) ? SHARED_HINT : undefined;
        const hint = type === lastType ? "Same as last" : sharedHint;
        return { label, icon, hint, onSelect: () => onAdd(type) };
    }

    if (itemTemplate !== undefined) {
        const templateItem: MenuItem = {
            label: itemTemplate.name,
            icon: LayoutTemplateIcon,
            onSelect: () => onAdd(itemTemplate),
        };
        return [[templateItem], buildEntries(undefined, buildItem)];
    }
    if (lastType === undefined) {
        return [buildEntries(undefined, buildItem)];
    }
    const lastLook = getFieldTypeLook(lastType);
    if (lastLook.textType !== undefined) {
        return [[buildItem(lastLook)], buildEntries(lastType, buildItem)];
    }
    const entries = buildEntries(undefined, buildItem);
    const isLast = ({ label }: TypeEntry): boolean => label === lastLook.label;
    return [entries.filter(isLast), entries.filter((entry) => !isLast(entry))];
}

// one entry per kind of JSON, the text types lie under Text
function buildEntries(currentType: FieldType | undefined, buildItem: (look: FieldTypeLook) => MenuItem): TypeEntry[] {
    const textTypes = FIELD_TYPES.filter(({ type, textType }) => textType !== undefined && type !== currentType);
    const textTypeItems = textTypes.map((look) => buildItem(look));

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
