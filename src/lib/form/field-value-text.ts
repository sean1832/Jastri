import type { FormulaField } from "../document/results";
import { writeText } from "../formula/tokens";

const ITEM_FIELDS_MAX = 4;
const TEXT_LENGTH_MAX = 40; // characters, as a description can fill a page

/**
 * Value of a field that a formula can name, for the user.
 *
 * @param field - Field that the formula can name.
 * @returns Value on one line as the formula would have it, a long text cut. `{3}` for an object with three fields,
 * `[3]` for a list with three items, and "Blank" for a field that is not filled in. For a field of the items of a list,
 * the first few values.
 */
export function writeFieldValue({ kind, text, isOfItems = false }: FormulaField): string {
    if (kind === "blank") {
        return "Blank";
    }
    if (isOfItems) {
        return cutText(text);
    }
    return kind === "text" ? writeText(cutText(text)) : text;
}

/**
 * Values of an item of a list, to tell it from the others.
 *
 * @param item - Item that the formula can name.
 * @param hiddenKeys - Keys of the fields to leave out.
 * @returns First filled fields with their values, such as `size: "M", price: 3.5`. For an item that is no object, its
 * value.
 */
export function writeItemValues(item: FormulaField, hiddenKeys: readonly string[] = []): string {
    if (item.kind !== "object") {
        return writeFieldValue(item);
    }
    const fields = item.findFields?.() ?? [];
    const shownFields = fields.filter(({ key, kind }) => kind !== "blank" && !hiddenKeys.includes(key));
    const values = shownFields.slice(0, ITEM_FIELDS_MAX).map((field) => `${field.key}: ${writeFieldValue(field)}`);
    return values.join(", ");
}

function cutText(text: string): string {
    const line = text.slice(0, TEXT_LENGTH_MAX + 1).replace(/\s+/g, " ");
    return text.length > TEXT_LENGTH_MAX ? `${line.slice(0, TEXT_LENGTH_MAX)}...` : line;
}
