import type { JastriDocument } from "./document";
import { readEditedText } from "./edited-text";
import { JsonError, writeJson } from "./json";
import { applyTextChange, findTextChange } from "./text-change";
import type { TextChange } from "./text-change";

/** Text of a file that is not JSON yet. */
export interface Draft {
    /** Last document that could be read. */
    readonly document: JastriDocument;
    /** What differs from the text of the document. Far smaller than the whole text, as the history keeps many drafts. */
    readonly change: TextChange;
    /** Why the text is not JSON, with the place. */
    readonly error: JsonError;
}

/**
 * Whether a state of a file is a draft.
 *
 * @param state - Document or draft.
 * @returns True for a draft.
 */
export function isDraft(state: JastriDocument | Draft): state is Draft {
    return "change" in state;
}

/**
 * State of a file after its text was edited.
 *
 * @param state - Document or draft before the edit.
 * @param text - Whole text of the file after the edit.
 * @param start - Document from before the first letter of a key was typed, as in `readEditedText`.
 * @returns Document for text that is JSON, else a draft. The last document itself when the text is back to its own.
 */
export function readTextEdit(
    state: JastriDocument | Draft,
    text: string,
    start?: JastriDocument,
): JastriDocument | Draft {
    const document = isDraft(state) ? state.document : state;
    try {
        return readEditedText(document, text, start);
    } catch (error) {
        const change = findTextChange(writeJson(document), text);
        if (!(error instanceof JsonError) || change === null) {
            throw error;
        }
        return { document, change, error };
    }
}

/**
 * Text of a file, whether it is JSON or not.
 *
 * @param state - Document or draft.
 * @returns Whole text, without a byte order mark.
 */
export function writeText(state: JastriDocument | Draft): string {
    return isDraft(state) ? applyTextChange(writeJson(state.document), state.change) : writeJson(state);
}
