/**
 * Message after fields were added to a template.
 *
 * @param fieldNames - Names of the new fields, at least one.
 * @param templateName - Name of the template.
 * @param lackingCount - Number of copies that lack one of the fields, at least 1.
 * @returns Message, such as "note was added to Dish. 11 copies don't have it yet."
 */
export function buildUpdateMessage(fieldNames: readonly string[], templateName: string, lackingCount: number): string {
    const isSingleField = fieldNames.length === 1;
    const added = isSingleField ? `${fieldNames[0]} was added` : `${fieldNames.length} fields were added`;
    const copies = lackingCount === 1 ? "1 copy doesn't" : `${lackingCount} copies don't`;
    return `${added} to ${templateName}. ${copies} have ${isSingleField ? "it" : "them"} yet.`;
}

/**
 * Message after one field was set in many copies of a template at once.
 *
 * @param copyCount - Number of copies that got the value, at least 1.
 * @param replacedCount - Number of those that had a value before.
 * @returns Message, such as "Updated 6 copies, replaced 4 values."
 */
export function buildSetMessage(copyCount: number, replacedCount: number): string {
    const updated = `Updated ${copyCount === 1 ? "1 copy" : `${copyCount} copies`}`;
    if (replacedCount === 0) {
        return `${updated}.`;
    }
    return `${updated}, replaced ${replacedCount === 1 ? "1 value" : `${replacedCount} values`}.`;
}

/**
 * Question after a field of a template was renamed, moved, or removed.
 *
 * @param change - What was done to the field, such as "Remove note".
 * @param copyCount - Number of copies that have the field, at least 1.
 * @returns Question, such as "Remove note in 11 copies too?"
 */
export function buildCopiesQuestion(change: string, copyCount: number): string {
    return `${change} in ${copyCount === 1 ? "1 copy" : `${copyCount} copies`} too?`;
}
