import { buildClip, buildPlainClip, writeClip } from "../document/clip";
import type { Clip } from "../document/clip";
import { readJson } from "../document/json";
import type { Content } from "../document/shape-home";
import type { JsonValue } from "../document/value";

/** Rows of a group or list on screen, for commands that start outside them. */
export interface OpenRows {
    /** Add the value of a clip at a place, from 0. */
    readonly paste: (index: number, clip: Clip) => void;
    /** Remove the row of a value. */
    readonly remove: (id: number) => void;
}

/** Text to correct before it can be pasted. */
export interface PasteRequest {
    /** Text to start with. Empty to have the user paste it. */
    readonly text: string;
    /** Receives the value once the dialog is closed, so it can move the focus. */
    readonly onPaste: (value: JsonValue) => void;
    /** Runs once the dialog is closed without a value. */
    readonly onCancel: () => void;
}

/** Cut, copy, and paste for all rows of a form. */
export interface RowClipboard {
    /** Rows on screen, by the id of their group or list. */
    readonly openRows: Map<number, OpenRows>;
    readonly onCut: (id: number) => void;
    readonly onCopy: (id: number) => void;
    /** Paste below the row of a value. */
    readonly onPaste: (id: number) => void;
    readonly onAskForJson: (request: PasteRequest) => void;
}

/** The last clip, with its text on the clipboard. */
interface LastClip {
    readonly clip: Clip;
    readonly text: string;
}

let lastClip: LastClip | null = null; // for every open file

/**
 * Text of a value for the clipboard. Its key and settings are kept until the next one.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @param indentation - Text of one level.
 * @returns JSON, undefined for an unknown id.
 */
export function buildClipboardText(content: Content, id: number, indentation: string): string | undefined {
    const clip = buildClip(content, id);
    if (clip === undefined) {
        return undefined;
    }
    const text = writeClip(clip, indentation);
    lastClip = { clip, text };
    return text;
}

/**
 * Clip of the text on the clipboard.
 *
 * @param text - Text to paste.
 * @returns The last clip while the text is still its own, else one without a key or settings.
 * @throws JsonError for text that is not JSON.
 */
export function readClipboardText(text: string): Clip {
    // Windows programs may change the line endings
    if (lastClip !== null && lastClip.text === text.replaceAll("\r\n", "\n")) {
        return lastClip.clip;
    }
    return buildPlainClip(readJson(text).root);
}
