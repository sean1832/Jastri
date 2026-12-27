import type { MenuItem } from "../controls/Menu.svelte";
import type { JsonValue } from "../document/value";
import { FIELD_TYPES, convertValue } from "./field-types";

/**
 * Menu items that change the type of a value.
 *
 * @param value - Value to change.
 * @param onConvert - Receives the value in its new type.
 * @returns One item for every other type, off where the change would lose data.
 */
export function buildTypeItems(value: JsonValue, onConvert: (newValue: JsonValue) => void): MenuItem[] {
    const looks = FIELD_TYPES.filter(({ type }) => type !== value.kind);
    return looks.map(({ type, label, icon }) => {
        const newValue = convertValue(value, type);
        if (newValue === null) {
            return { label, icon, hint: "Would lose data", isDisabled: true, onSelect: () => {} };
        }
        return { label, icon, onSelect: () => onConvert(newValue) };
    });
}
