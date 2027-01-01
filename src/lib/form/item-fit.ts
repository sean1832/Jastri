import { KIND_NAMES } from "../document/checks";
import type { Clip } from "../document/clip";
import { EMPTY_SCHEMA } from "../document/schema";
import type { JsonValue } from "../document/value";
import { buildListName, convertItem } from "./item-type";
import type { ItemType } from "./item-type";

/** Clips that fit into a list. */
export interface FittedClips {
    readonly clips: readonly Clip[];
    /** Whether a value had to be converted, such as 5 to "5". */
    readonly isConverted: boolean;
}

/**
 * Clips as items of a list.
 *
 * @param clips - Clips to paste.
 * @param itemType - Type of the items.
 * @returns Clips with values of that type. Null when one of them would lose data.
 */
export function fitClips(clips: readonly Clip[], itemType: ItemType): FittedClips | null {
    const fitted: Clip[] = [];
    for (const clip of clips) {
        const value = convertItem(clip.value, itemType);
        if (value === null) {
            return null;
        }
        fitted.push(value === clip.value ? clip : { ...clip, value, schema: EMPTY_SCHEMA }); // settings of the old type
    }
    return { clips: fitted, isConverted: fitted.some((clip, index) => clip !== clips[index]) };
}

/**
 * Message for a value that a list does not take.
 *
 * @param values - Values to add.
 * @param itemType - Type of the items of the list.
 * @returns Message about the first value that would lose data, such as "List of Number cannot take a text."
 */
export function buildRefusal(values: readonly JsonValue[], itemType: ItemType): string {
    const value = values.find((candidate) => convertItem(candidate, itemType) === null);
    const name = value === undefined || value.kind === "null" ? "this value" : KIND_NAMES[value.kind];
    return `${buildListName(itemType)} cannot take ${name}.`;
}
