import type { TemplateMatch } from "../document/template-search";

const NAMES_MAX = 2;

/**
 * Note beside a match in the list of matches.
 *
 * @param match - Match to describe.
 * @returns Note, such as "12 items, some lack price". Empty for one value with every field.
 */
export function buildMatchNote({ count, isWholeList, missingNames }: TemplateMatch): string {
    const parts: string[] = [];
    if (count > 1 || isWholeList) {
        const unit = isWholeList ? "item" : "place";
        parts.push(count === 1 ? `1 ${unit}` : `${count} ${unit}s`);
    }
    if (missingNames.length > 0) {
        const isShort = missingNames.length <= NAMES_MAX;
        const names = isShort ? missingNames.join(" and ") : `${missingNames.length} fields`;
        parts.push(count === 1 ? `lacks ${names}` : `some lack ${names}`);
    }
    return parts.join(", ");
}
