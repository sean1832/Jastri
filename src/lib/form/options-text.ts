/**
 * Options in a text with one per line.
 *
 * @param text - Text as typed.
 * @returns Options in order, without spaces around them. Blank lines and repeats are left out. Undefined for none.
 */
export function readOptions(text: string): readonly string[] | undefined {
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    const options = new Set(lines.filter((line) => line !== ""));
    return options.size === 0 ? undefined : [...options];
}
