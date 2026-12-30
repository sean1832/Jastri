const DEFAULT_INDENTATION = "  "; // 2 spaces
const LINE_AT_EDGE = /[[{,][ \t]*\r?\n[^\s\]}/]/; // a field or item without any space before it

/**
 * One level of indentation in a JSON file.
 *
 * @param text - Whole text of the file.
 * @returns Spaces or tabs before the first indented line, empty when the fields and items start at the left
 *     edge. Two spaces when all of the text is on one line.
 */
export function readIndentation(text: string): string {
    const firstIndentedLine = /\n([ \t]+)[^\s*/]/.exec(text); // skips blank and comment lines
    if (firstIndentedLine === null) {
        return LINE_AT_EDGE.test(text) ? "" : DEFAULT_INDENTATION;
    }
    return firstIndentedLine[1]; // the part in brackets
}

/**
 * Indentation of the last line in the text before an entry or a closing bracket.
 *
 * @param before - Spaces, line breaks, and comments.
 * @returns Spaces or tabs, undefined when the text has no line break.
 */
export function findIndentation(before: string): string | undefined {
    return /[\r\n]([ \t]*)[^\r\n]*$/.exec(before)?.[1];
}
