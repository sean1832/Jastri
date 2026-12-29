/**
 * Message after fields were added to a template.
 *
 * @param fieldNames - Names of the new fields, at least one.
 * @param templateName - Name of the template.
 * @param lackingCount - Number of copies that lack one of the fields, at least 1.
 * @returns Message, such as "note was added to Dish. 11 others don't have it yet."
 */
export function buildUpdateMessage(fieldNames: readonly string[], templateName: string, lackingCount: number): string {
    const isSingleField = fieldNames.length === 1;
    const added = isSingleField ? `${fieldNames[0]} was added` : `${fieldNames.length} fields were added`;
    const others = lackingCount === 1 ? "1 other doesn't" : `${lackingCount} others don't`;
    return `${added} to ${templateName}. ${others} have ${isSingleField ? "it" : "them"} yet.`;
}
