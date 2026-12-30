import { applyTextChange, findTextChange } from "../document/text-change";
import type { ValueRange } from "../document/value-range";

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
 * Places in the editor where all fields and items start. Quicker than looking for them one by one.
 *
 * @param text - Text of the file.
 * @param ranges - Ranges in it, in file order.
 * @returns Offsets in the text of the editor, by the id of the value.
 */
export function findEditorStarts(text: string, ranges: readonly ValueRange[]): Map<number, number> {
    const starts = new Map<number, number>();
    let lineBreakCount = 0;
    let lineBreak = text.indexOf("\r\n");
    for (const { valueId, from } of ranges) {
        while (lineBreak !== -1 && lineBreak < from) {
            lineBreakCount += 1;
            lineBreak = text.indexOf("\r\n", lineBreak + 2);
        }
        starts.set(valueId, from - lineBreakCount);
    }
    return starts;
}

/**
 * Quick way to find many places of a file in the editor, in any order.
 *
 * @param text - Text of the file.
 * @returns Gives the offset in the text of the editor for an offset in the file.
 */
export function buildEditorOffsetFinder(text: string): (offset: number) => number {
    const lineBreaks: number[] = [];
    let lineBreak = text.indexOf("\r\n");
    while (lineBreak !== -1) {
        lineBreaks.push(lineBreak);
        lineBreak = text.indexOf("\r\n", lineBreak + 2);
    }
    // binary search for the number of line breaks before the offset
    return (offset) => {
        let low = 0;
        let high = lineBreaks.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (lineBreaks[middle] < offset) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }
        return offset - low;
    };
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
