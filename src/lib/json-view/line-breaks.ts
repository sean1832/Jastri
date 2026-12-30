import { applyTextChange, findTextChange } from "../document/text-change";

/**
 * Text as the editor holds it, with every line break as `\n`.
 *
 * @param text - Text of a file.
 * @returns Text for the editor.
 */
export function writeEditorText(text: string): string {
    return text.replaceAll(/\r\n?/g, "\n");
}

/**
 * Text of a file after an edit in the editor. Every line break that was not edited stays as it was in the file.
 *
 * @param text - Text of the file before the edit.
 * @param editorText - Text of the editor after the edit.
 * @param lineEnding - Line break to use for new lines.
 * @returns New text of the file, or the same text when nothing was edited.
 */
export function readEditorText(text: string, editorText: string, lineEnding: string): string {
    const change = findTextChange(writeEditorText(text), editorText);
    if (change === null) {
        return text;
    }
    return applyTextChange(text, {
        from: findFileOffset(text, change.from),
        to: findFileOffset(text, change.to),
        insert: change.insert.replaceAll("\n", lineEnding),
    });
}

/**
 * Place in the editor of a place in the file.
 *
 * @param text - Text of the file.
 * @param offset - Offset in it.
 * @returns Offset in the text of the editor.
 */
export function findEditorOffset(text: string, offset: number): number {
    let editorOffset = offset;
    let lineBreak = text.indexOf("\r\n");
    while (lineBreak !== -1 && lineBreak + 2 <= offset) {
        editorOffset -= 1;
        lineBreak = text.indexOf("\r\n", lineBreak + 2);
    }
    return editorOffset;
}

/**
 * Place in the file of a place in the editor. A `\r\n` takes two characters there and one here.
 *
 * @param text - Text of the file.
 * @param editorOffset - Offset in the text of the editor.
 * @returns Offset in the file.
 */
export function findFileOffset(text: string, editorOffset: number): number {
    let offset = editorOffset;
    let lineBreak = text.indexOf("\r\n");
    while (lineBreak !== -1 && lineBreak < offset) {
        offset += 1;
        lineBreak = text.indexOf("\r\n", lineBreak + 2);
    }
    return offset;
}
