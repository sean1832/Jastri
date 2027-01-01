import type { PathStyle } from "./file-path-text";
import type { IdentifierStyle } from "./identifier-text";
import type { Field, JsonValue } from "./value";

/** Every text type. */
export const TEXT_TYPES = ["multiline", "dateTime", "color", "url", "filePath", "choice", "identifier"] as const;

/** A field type derived from Text. The file holds plain text for each of them. */
export type TextType = (typeof TEXT_TYPES)[number];

/** Kind of JSON that every item of a list has. Mixed for a list whose items may differ. */
export type ItemKind = "mixed" | Exclude<JsonValue["kind"], "null">;

/** Step from a list of one type to its items, which share one shape. */
export const EVERY_ITEM = Symbol("every item");

/** Way from the root to one place in the data: the key of a field, or `EVERY_ITEM`. Empty for the root. */
export type Place = readonly (string | typeof EVERY_ITEM)[];

/** The settings of one place in the data. The styles of an ID and a file path have no effect on any other value. */
export interface Shape extends IdentifierStyle, PathStyle {
    /** Help text of the field, never blank. Undefined for none. Has no effect on an item. */
    readonly description?: string;
    /** Whether the field must not be blank. Undefined for no. Has no effect on an item. */
    readonly isRequired?: boolean;
    /** Whether the items of a list must differ in the field. Undefined for no. Has no effect outside a list of one type. */
    readonly isUnique?: boolean;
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
    /**
     * Formula that gives the number, as typed and never blank. Undefined for a number that the user fills in. It uses the
     * fields beside it, so it has no effect on an item.
     */
    readonly formula?: string;
    /** Key of the template that the value follows on its own, not through its list. Undefined for none. */
    readonly templateKey?: string;
    /** Undefined for a list that never got one, its items then tell. Not used for a list that follows a template. */
    readonly itemKind?: ItemKind;
    /** Key of the template that every item of the list follows. Undefined for none. */
    readonly itemTemplateKey?: string;
    /** Shape that every item shares. Undefined without settings, for a mixed list, and for one that follows a template. */
    readonly items?: Shape;
    /** Shapes of the fields inside, by key. A field without settings has none. */
    readonly fields?: ReadonlyMap<string, Shape>;
    /** Keywords of the schema file that Jastri does not use. They are kept and written back. */
    readonly otherKeywords?: readonly Field[];
}

/** Settings of a field that stay when its value gets another type or follows a template. */
export type FieldSettings = Pick<Shape, "description" | "isRequired" | "isUnique">;

/** Settings of the value at one place alone, without those of the fields and items inside. */
export type Settings = Omit<Shape, keyof FieldSettings | "items" | "fields" | "otherKeywords">;

/** Shape of a place without settings. */
export const EMPTY_SHAPE: Shape = {};

/**
 * Settings of a field alone.
 *
 * @param shape - Shape of the field.
 * @returns Shape without the settings of the value. `EMPTY_SHAPE` when none are left.
 */
export function pickFieldSettings({ description, isRequired, isUnique }: Shape): Shape {
    const settings = { description, isRequired, isUnique };
    return isEmptyShape(settings) ? EMPTY_SHAPE : settings;
}

/**
 * Settings of a value without those of its field, and without the formula, which uses the fields beside it.
 *
 * @param shape - Shape of the field.
 * @returns Shape for another place, such as an item or a template. The same shape when there are none to drop.
 */
export function dropFieldSettings(shape: Shape): Shape {
    if (pickFieldSettings(shape) === EMPTY_SHAPE && shape.formula === undefined) {
        return shape;
    }
    return { ...shape, description: undefined, isRequired: undefined, isUnique: undefined, formula: undefined };
}

/**
 * Shape of one place.
 *
 * @param rootShape - Shape of the root. It may also be the one of a template.
 * @param place - Way from the root to the place.
 * @returns Shape, undefined when the place has no settings.
 */
export function findShape(rootShape: Shape, place: Place): Shape | undefined {
    let shape: Shape | undefined = rootShape;
    for (const step of place) {
        shape = step === EVERY_ITEM ? shape?.items : shape?.fields?.get(step);
    }
    return shape;
}

/**
 * Shape of the root with the shape of one place replaced.
 *
 * @param rootShape - Shape of the root. It may also be the one of a template.
 * @param place - Way from the root to the place.
 * @param newShape - Shape to put there. `EMPTY_SHAPE` removes the settings of the place and of everything in it.
 * @returns New shape of the root. It holds no empty shapes.
 */
export function replaceShape(rootShape: Shape, place: Place, newShape: Shape): Shape {
    if (place.length === 0) {
        return newShape;
    }
    const [step, ...innerPlace] = place;
    const inner = replaceShape(findShape(rootShape, [step]) ?? EMPTY_SHAPE, innerPlace, newShape);
    if (step === EVERY_ITEM) {
        return { ...rootShape, items: isEmptyShape(inner) ? undefined : inner };
    }
    const fields = new Map(rootShape.fields);
    if (isEmptyShape(inner)) {
        fields.delete(step);
    } else {
        fields.set(step, inner);
    }
    return { ...rootShape, fields };
}

/**
 * Whether a shape holds no settings.
 *
 * @param shape - Shape to look at.
 * @returns True without settings, shapes of fields and items, and other keywords.
 */
export function isEmptyShape({ items, fields, otherKeywords, ...settings }: Shape): boolean {
    const hasItemSettings = items !== undefined && !isEmptyShape(items);
    const hasFields = fields !== undefined && fields.size > 0;
    const hasOtherKeywords = otherKeywords !== undefined && otherKeywords.length > 0;
    const hasSettings = Object.values(settings).some((setting) => setting !== undefined);
    return !hasSettings && !hasItemSettings && !hasFields && !hasOtherKeywords;
}
