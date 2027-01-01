import type { Shape } from "../document/shape";

/** Text in place of a setting that differs between the selected rows. */
export const MIXED_TEXT = "Mixed";

/** Name of one setting, of a field or of its value. */
type ShapeSettingName = Exclude<keyof Shape, "items" | "fields" | "otherKeywords">;

/** Settings of several values at once. */
export interface SharedSettings {
    /** Settings that are the same in all of them. */
    readonly shape: Shape;
    /** Names of the settings that differ. */
    readonly mixedNames: ReadonlySet<ShapeSettingName>;
}

/**
 * Settings that several values have in common.
 *
 * @param shapes - Settings of each value, at least one.
 * @returns Shared settings. For one value, all of its own.
 */
export function findSharedSettings(shapes: readonly Shape[]): SharedSettings {
    const shared: Record<string, unknown> = {};
    const mixedNames = new Set<ShapeSettingName>();
    for (const name of findSettingNames(shapes)) {
        const values = shapes.map((shape) => shape[name]);
        if (values.every((value) => isSameSetting(value, values[0]))) {
            shared[name] = values[0];
        } else {
            mixedNames.add(name);
        }
    }
    return { shape: shared, mixedNames };
}

function findSettingNames(shapes: readonly Shape[]): ReadonlySet<ShapeSettingName> {
    const names = new Set<ShapeSettingName>();
    for (const { items, fields, otherKeywords, ...settings } of shapes) {
        for (const name of Object.keys(settings) as ShapeSettingName[]) {
            names.add(name); // Object.keys gives plain strings
        }
    }
    return names;
}

// options are the only setting that is a list
function isSameSetting(value: Shape[ShapeSettingName], other: Shape[ShapeSettingName]): boolean {
    if (!Array.isArray(value) || !Array.isArray(other)) {
        return value === other;
    }
    return value.length === other.length && value.every((option, index) => option === other[index]);
}
