/** File command with a keyboard shortcut. */
export type FileCommand = "new" | "open" | "save" | "saveAs" | "close" | "undo" | "redo";

const IS_MAC = navigator.userAgent.includes("Mac");

/** Key held for shortcuts, for showing on screen. */
export const SHORTCUT_KEY = IS_MAC ? "Cmd" : "Ctrl";

/** Part of a key press that decides the command. */
export type KeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/**
 * File command of a key press.
 *
 * @param press - Key press.
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns Command. Null when the keys are not a file shortcut.
 */
export function findFileCommand(press: KeyPress, isMac: boolean = IS_MAC): FileCommand | null {
    const isHeld = isMac ? press.metaKey && !press.ctrlKey : press.ctrlKey && !press.metaKey;
    if (!isHeld || press.altKey) {
        return null; // AltGr counts as Ctrl and Alt
    }
    const key = press.key.toLowerCase(); // uppercase with Shift or Caps Lock
    if (press.shiftKey) {
        return findShiftCommand(key);
    }
    switch (key) {
        case "n":
            return "new";
        case "o":
            return "open";
        case "s":
            return "save";
        case "w":
            return "close";
        case "z":
            return "undo";
        case "y":
            return "redo";
        default:
            return null;
    }
}

function findShiftCommand(key: string): FileCommand | null {
    switch (key) {
        case "s":
            return "saveAs";
        case "z":
            return "redo";
        default:
            return null;
    }
}
