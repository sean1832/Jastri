import { IS_MAC } from "../controls/shortcut-key";

/** File command with a keyboard shortcut. */
export type FileCommand =
    | "new"
    | "open"
    | "save"
    | "saveAs"
    | "close"
    | "undo"
    | "redo"
    | "find"
    | "replace"
    | "findNext"
    | "findPrevious"
    | "toggleSidePanel"
    | "toggleNavigationPanel"
    | "toggleProblemsPanel"
    | "moveTabLeft"
    | "moveTabRight"
    | TabMove;

/** Way to another tab: by last use, or by place in the bar. */
export type TabMove = "olderTab" | "newerTab" | "leftTab" | "rightTab";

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
    const tabCommand = findTabCommand(press);
    if (tabCommand !== null) {
        return tabCommand;
    }
    if (press.key === "F3" && !press.ctrlKey && !press.metaKey && !press.altKey) {
        return press.shiftKey ? "findPrevious" : "findNext";
    }
    const isHeld = isMac ? press.metaKey && !press.ctrlKey : press.ctrlKey && !press.metaKey;
    if (!isHeld) {
        return null;
    }
    const key = press.key.toLowerCase(); // uppercase with Shift or Caps Lock
    if (press.altKey) {
        return press.shiftKey ? null : findAltCommand(key, isMac);
    }
    if (press.shiftKey) {
        return findShiftCommand(key);
    }
    switch (key) {
        case "b":
            return "toggleNavigationPanel";
        case "f":
            return "find";
        case "h":
            return isMac ? null : "replace"; // Cmd+H hides the app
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

// https://code.visualstudio.com/docs/reference/default-keybindings, Ctrl on a Mac too
function findTabCommand(press: KeyPress): FileCommand | null {
    if (!press.ctrlKey || press.metaKey || press.altKey) {
        return null;
    }
    switch (press.key) {
        case "Tab":
            return press.shiftKey ? "newerTab" : "olderTab";
        case "PageUp":
            return press.shiftKey ? "moveTabLeft" : "leftTab";
        case "PageDown":
            return press.shiftKey ? "moveTabRight" : "rightTab";
        default:
            return null;
    }
}

// AltGr counts as Ctrl and Alt, but types another character
function findAltCommand(key: string, isMac: boolean): FileCommand | null {
    // Option+B types an integral sign
    if (key === "b" || (isMac && key === "\u222b")) {
        return "toggleSidePanel";
    }
    // Option+F types a florin sign
    if (isMac && (key === "f" || key === "\u0192")) {
        return "replace";
    }
    return null;
}

function findShiftCommand(key: string): FileCommand | null {
    switch (key) {
        case "m":
            return "toggleProblemsPanel";
        case "s":
            return "saveAs";
        case "z":
            return "redo";
        default:
            return null;
    }
}
