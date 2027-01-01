import { resolveItemKind } from "./item-kind";
import { isEmptySchema } from "./schema";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import type { Content } from "./shape-home";
import type { JsonValue } from "./value";

/**
 * Whether a file needs a sidecar to open again as it is now.
 *
 * @param content - Values and settings.
 * @returns True with templates, settings, or a lock, and for a mixed list whose items all have one type. The JSON alone
 * does not tell that one. Any other item type does not count, as the items mostly tell it.
 */
export function needsSidecar({ root, schema }: Content): boolean {
    return !isEmptySchema(schema) || holdsHiddenMix(root, schema.rootShape, schema.itemShapes);
}

// there are no templates, so a shape is all that tells the settings of a place
function holdsHiddenMix(value: JsonValue, shape: Shape, itemShapes: ReadonlyMap<number, Shape>): boolean {
    const hasSettings = shape !== EMPTY_SHAPE || itemShapes.size > 0;
    if (!hasSettings) {
        return false; // saves the walk through a large file
    }
    if (value.kind === "object") {
        return value.fields.some((field) => {
            return holdsHiddenMix(field.value, shape.fields?.get(field.key) ?? EMPTY_SHAPE, itemShapes);
        });
    }
    if (value.kind !== "list") {
        return false;
    }
    const itemKind = resolveItemKind(value, EMPTY_SHAPE, []);
    if (shape.itemKind === "mixed" && itemKind !== undefined && itemKind !== "mixed") {
        return true;
    }
    return value.items.some((item) => {
        return holdsHiddenMix(item.value, itemShapes.get(item.value.id) ?? shape.items ?? EMPTY_SHAPE, itemShapes);
    });
}
