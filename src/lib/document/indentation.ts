const DEFAULT_INDENTATION = "  "; // 2 spaces

/**
 * One level of indentation in a JSON file.
 *
 * @param text - Whole text of the file.
 * @returns Spaces or tabs before the first indented line, two spaces when no line is indented.
 */
export function readIndentation(text: string): string {
    const firstIndentedLine = /\n([ \t]+)[^\s*/]/.exec(text); // skips blank and comment lines
    if (firstIndentedLine === null) {
        return DEFAULT_INDENTATION;
    }
    return firstIndentedLine[1]; // the part in brackets
}
