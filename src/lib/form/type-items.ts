import type { MenuItem } from "../controls/Menu.svelte";
import type { JsonValue } from "../document/value";
import { FIELD_TYPES, convertValue } from "./field-types";
import type { FieldType } from "./field-types";

/**
 * Menu items that change the type of a value.
 *
 * @param value - Value to change.
 * @param onConvert - Receives the picked type.
 * @returns One item for every other type, with a warning where the change loses data.
 */
export function buildTypeItems(value: JsonValue, onConvert: (type: FieldType) => void): MenuItem[] {
    const looks = FIELD_TYPES.filter(({ type }) => type !== value.kind);
    return looks.map(({ type, label, icon }) => {
        const warning = convertValue(value, type) === null ? "Loses data" : undefined;
        return { label, icon, warning, onSelect: () => onConvert(type) };
    });
}
