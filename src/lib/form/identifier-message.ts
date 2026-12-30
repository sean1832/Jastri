import type { RestyledDocument } from "../document/identifiers";

/**
 * Message after the format of an ID field changed.
 *
 * @param counts - How many texts changed.
 * @returns One sentence.
 */
export function buildIdentifierMessage({ changedCount, linkCount }: Omit<RestyledDocument, "document">): string {
    const ids = changedCount === 1 ? "1 ID" : `${changedCount} IDs`;
    if (linkCount === 0) {
        return `Changed ${ids}.`;
    }
    return `Changed ${ids}, and ${linkCount === 1 ? "1 link" : `${linkCount} links`} to ${changedCount === 1 ? "it" : "them"}.`;
}
