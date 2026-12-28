/** A field type derived from Text. The file holds plain text for each of them. */
export type TextType = "multiline" | "date" | "time" | "dateTime" | "color";

/** The settings of one place in the data. */
export interface Shape {
    /** Undefined for plain text. Has no effect while the place holds something other than a text. */
    readonly textType?: TextType;
    /** Shapes of the fields inside, by key. A field without settings has none. */
    readonly fields?: ReadonlyMap<string, Shape>;
}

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
    if (isEmpty(inner)) {
        fields.delete(key);
    } else {
        fields.set(key, inner);
    }
    return { ...rootShape, fields };
}

function isEmpty(shape: Shape): boolean {
    return shape.textType === undefined && (shape.fields === undefined || shape.fields.size === 0);
}
