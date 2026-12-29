import type { Field } from "./value";

/** Every text type. */
export const TEXT_TYPES = ["multiline", "dateTime", "color", "choice"] as const;

/** A field type derived from Text. The file holds plain text for each of them. */
export type TextType = (typeof TEXT_TYPES)[number];

/** The settings of one place in the data. */
export interface Shape {
    /** Undefined for plain text. Has no effect while the place holds something other than a text. */
    readonly textType?: TextType;
    /** Texts that a choice offers, at least one. Undefined for none. */
    readonly options?: readonly string[];
    /** Smallest number the place takes, as written in a schema file. Undefined for no limit. */
    readonly minimum?: string;
    /** Largest number the place takes, as written in a schema file. Undefined for no limit. */
    readonly maximum?: string;
    /** Whether the place takes only integers. Undefined for any number. */
    readonly isInteger?: boolean;
    /** Whether a number with both limits shows a slider. Undefined for no. */
    readonly isSlider?: boolean;
    /** Distance between two places of the slider, as written in a schema file. Undefined for the default. */
    readonly step?: string;
    /** Key of the template that every item of the list follows. Undefined for items of any type. */
    readonly itemTemplateKey?: string;
    /** Shapes of the fields inside, by key. A field without settings has none. */
    readonly fields?: ReadonlyMap<string, Shape>;
    /** Keywords of the schema file that Jastri does not use. They are kept and written back. */
    readonly otherKeywords?: readonly Field[];
}

/** The settings of one place alone, without those of the fields inside. */
export type Settings = Omit<Shape, "fields" | "otherKeywords">;

/** Shape of a place without settings. */
export const EMPTY_SHAPE: Shape = {};

/**
 * Shape of one place.
 *
 * @param rootShape - Shape of the root.
 * @param keys - Keys that lead from the root to the place. Empty for the root.
 * @returns Shape, undefined when the place has no settings.
 */
export function findShape(rootShape: Shape, keys: readonly string[]): Shape | undefined {
    let shape: Shape | undefined = rootShape;
    for (const key of keys) {
        shape = shape?.fields?.get(key);
    }
    return shape;
}

/**
 * Shape of the root with the shape of one place replaced.
 *
 * @param rootShape - Shape of the root.
 * @param keys - Keys that lead from the root to the place. Empty for the root.
 * @param newShape - Shape to put there. `EMPTY_SHAPE` removes the settings of the place and of everything in it.
 * @returns New shape of the root. It holds no empty shapes.
 */
export function replaceShape(rootShape: Shape, keys: readonly string[], newShape: Shape): Shape {
    if (keys.length === 0) {
        return newShape;
    }
    const [key, ...innerKeys] = keys;
    const inner = replaceShape(rootShape.fields?.get(key) ?? EMPTY_SHAPE, innerKeys, newShape);
    const fields = new Map(rootShape.fields);
    if (isEmptyShape(inner)) {
        fields.delete(key);
    } else {
        fields.set(key, inner);
    }
    return { ...rootShape, fields };
}

/**
 * Whether a shape holds no settings.
 *
 * @param shape - Shape to look at.
 * @returns True without settings, shapes of fields, and other keywords.
 */
export function isEmptyShape({ fields, otherKeywords, ...settings }: Shape): boolean {
    const hasFields = fields !== undefined && fields.size > 0;
    const hasOtherKeywords = otherKeywords !== undefined && otherKeywords.length > 0;
    const hasSettings = Object.values(settings).some((setting) => setting !== undefined);
    return !hasSettings && !hasFields && !hasOtherKeywords;
}
