/**
 * Column of the entry that a cursor belongs to. In the spaces before an entry, that is where the entry starts. After
 * the comma at the end of a line or before a `//` comment, it is where the entry ends.
 *
 * @param line - Text of the line.
 * @param column - Column of the cursor.
 * @returns Column in the entry, or the same column in an empty line.
 */
export function findEntryColumn(line: string, column: number): number {
    const start = line.search(/\S/);
    if (start === -1) {
        return column;
    }
    if (column <= start) {
        return start;
    }
    if (/^[\s,]*(?:\/\/.*)?$/.test(line.slice(column))) {
        return line.slice(0, column).replace(/[\s,]+$/, "").length;
    }
    return column;
}
