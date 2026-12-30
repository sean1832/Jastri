/** One part of a text to put other text in the place of. */
export interface TextChange {
    /** Offset of the first replaced character. */
    readonly from: number;
    /** Offset after the last replaced character. */
    readonly to: number;
    readonly insert: string;
}

/**
 * Smallest single change that turns one text into another.
 *
 * @param oldText - Text to change.
 * @param newText - Text after the change.
 * @returns Change. Null when the texts are the same.
 */
export function findTextChange(oldText: string, newText: string): TextChange | null {
    if (oldText === newText) {
        return null;
    }
    const sharedMax = Math.min(oldText.length, newText.length);
    let from = 0;
    while (from < sharedMax && oldText.charCodeAt(from) === newText.charCodeAt(from)) {
        from += 1;
    }
    let to = oldText.length;
    let newTo = newText.length;
    while (to > from && newTo > from && oldText.charCodeAt(to - 1) === newText.charCodeAt(newTo - 1)) {
        to -= 1;
        newTo -= 1;
    }
    return { from, to, insert: newText.slice(from, newTo) };
}

/**
 * Text after a change.
 *
 * @param text - Text to change.
 * @param change - What to replace.
 * @returns New text.
 */
export function applyTextChange(text: string, change: TextChange): string {
    return text.slice(0, change.from) + change.insert + text.slice(change.to);
}
