import type { Replacement } from "../document/replace";

/**
 * Message after a replace.
 *
 * @param counts - What changed and what stayed.
 * @returns One to three sentences.
 */
export function buildReplaceMessage({
    replacedCount,
    skippedKeyCount,
    skippedValueCount,
}: Omit<Replacement, "document">): string {
    const sentences = [replacedCount === 0 ? "Nothing was replaced." : `Replaced ${count(replacedCount, "result")}.`];
    if (skippedKeyCount > 0) {
        sentences.push(`Skipped ${count(skippedKeyCount, "key")}, as the new key is taken or blank.`);
    }
    if (skippedValueCount > 0) {
        sentences.push(`Skipped ${count(skippedValueCount, "value")}, as the new text does not fit the type.`);
    }
    return sentences.join(" ");
}

function count(amount: number, noun: string): string {
    return amount === 1 ? `1 ${noun}` : `${amount} ${noun}s`;
}
