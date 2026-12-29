import type { ItemKind, Shape } from "./shape";
import type { JsonValue, ListValue } from "./value";

/**
 * Kind of the items of a list. A null has no say, it stands for a blank value of any kind.
 *
 * @param list - List to look at.
 * @param listShape - Settings of the list.
 * @returns Kind from the settings, else the one that all items have. Mixed for items that differ and for an empty list.
 */
export function resolveItemKind(list: ListValue, listShape: Shape): ItemKind {
    if (listShape.itemKind !== undefined) {
        return listShape.itemKind;
    }
    let sharedKind: ItemKind | undefined;
    for (const { value } of list.items) {
        if (value.kind === "null") {
            continue;
        }
        if (sharedKind !== undefined && value.kind !== sharedKind) {
            return "mixed";
        }
        sharedKind = value.kind;
    }
    return sharedKind ?? "mixed";
}

/**
 * Whether a list takes a value.
 *
 * @param kind - Kind of the value.
 * @param itemKind - Kind of the items. Undefined for a list that never got one.
 * @returns True for the same kind and for null. Always true for a mixed list and for an undefined kind.
 */
export function fitsItemKind(kind: JsonValue["kind"], itemKind: ItemKind | undefined): boolean {
    return itemKind === undefined || itemKind === "mixed" || kind === "null" || kind === itemKind;
}
