import type { MenuPoint } from "../controls/menu-point";
import type { MenuGroups } from "../controls/MenuEntries.svelte";
import { buildClip, readClip, writeClip } from "../document/clip";
import type { Clip } from "../document/clip";
import type { ClearedField } from "../document/missing-fields";
import type { Content } from "../document/shape-home";
import type { JsonValue } from "../document/value";

/** Rows of an object or list on screen, for commands that start outside them. */
export interface OpenRows {
    /** Tells whether rows can be added. False for an object and for a mixed list while the structure is locked. */
    readonly takesNew: () => boolean;
    /** Add a blank item at a place, from 0. Tells whether it could, as only a list of one type has no type to ask for. */
    readonly addBlank: (index: number) => boolean;
    /** Menu entries that add a value at a place, from 0. */
    readonly buildNewItems: (index: number) => MenuGroups;
    /** Add a clip at a place, from 0. At the end by default. */
    readonly paste: (clip: Clip, index?: number) => void;
    /** Remove the row of a value. */
    readonly remove: (id: number) => void;
    /** Move the row of a value to an index in the same object or list. */
    readonly move: (id: number, index: number) => void;
    /** Tells whether a value can be dropped here. Always true for one that can move inside this object or list. */
    readonly takesDrop: (value: JsonValue) => boolean;
    /** Move a value from another object or list to an index in this one. A list may refuse it. */
    readonly receive: (value: JsonValue, index: number) => void;
    /** Give up the row of an entry that goes to another object or list. */
    readonly forget: (id: number) => void;
    /** Keep the row of a field that the user left blank outside the rows, at its place. */
    readonly keep: (clearedField: ClearedField) => void;
    /** Open the menu of the row of a value at a place on screen. */
    readonly openMenu: (id: number, point: MenuPoint) => void;
    /** Tells whether the menu of the row of a value is open. */
    readonly isMenuOpen: (id: number) => boolean;
    /** Bring the row of a value on screen that is hidden in a long object or list. */
    readonly reveal: (id: number) => void;
    /** Label of the row of a value. Undefined when there is none. */
    readonly findLabel: (id: number) => string | undefined;
    /** Id of the value in the row of a field that the object lacks. Undefined when no row shows it. */
    readonly findMissingId: (key: string) => number | undefined;
}

/** Text to correct before it can be pasted. */
export interface PasteRequest {
    /** Text to start with. Empty to have the user paste it. */
    readonly text: string;
    /** Receives the clip once the dialog is closed, so it can move the focus. */
    readonly onPaste: (clip: Clip) => void;
    /** Runs once the dialog is closed without a value. */
    readonly onCancel: () => void;
}

/** Cut, copy, and paste for all rows of a form. */
export interface RowClipboard {
    /** Rows on screen, by the id of their object or list. */
    readonly openRows: Map<number, OpenRows>;
    readonly onCut: (id: number) => void;
    readonly onCopy: (id: number) => void;
    /** Copy a value without its key. */
    readonly onCopyValue: (id: number) => void;
    /** Paste below the row of a value. */
    readonly onPaste: (id: number) => void;
    readonly onAskForJson: (request: PasteRequest) => void;
    /** Ask for JSON to add at the end of the list in the row of a value. */
    readonly onPasteInto: (id: number) => void;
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
 * @param isValueOnly - Whether the key is left out. False by default.
 * @returns JSON, such as `"port": 80` for a field. Undefined for an unknown id.
 */
export function buildClipboardText(
    content: Content,
    id: number,
    indentation: string,
    isValueOnly = false,
): string | undefined {
    const fullClip = buildClip(content, id);
    if (fullClip === undefined) {
        return undefined;
    }
    const clip = isValueOnly ? { ...fullClip, key: undefined } : fullClip;
    const text = writeClip(clip, indentation);
    lastClip = { clip, text };
    return text;
}

/**
 * Clip of the text on the clipboard.
 *
 * @param text - Text to paste.
 * @returns The last clip while the text is still its own, else one without a key or settings.
 * @throws JsonError for text that is neither JSON nor some fields or items of it.
 */
export function readClipboardText(text: string): Clip {
    // Windows programs may change the line endings
    if (lastClip !== null && lastClip.text === text.replaceAll("\r\n", "\n")) {
        return lastClip.clip;
    }
    return readClip(text);
}
