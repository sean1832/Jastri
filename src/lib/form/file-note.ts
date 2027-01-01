/**
 * Message after the style of a field of file paths changed.
 *
 * @param changedCount - Number of paths that changed, at least 1.
 * @returns One sentence.
 */
export function buildPathStyleMessage(changedCount: number): string {
    return `Changed ${changedCount === 1 ? "1 file path" : `${changedCount} file paths`}.`;
}
