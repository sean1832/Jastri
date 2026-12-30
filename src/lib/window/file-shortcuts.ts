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
    | "findNext"
    | "findPrevious"
    | "toggleSidePanel"
    | "toggleProblemsPanel"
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
    const tabMove = findTabMove(press);
    if (tabMove !== null) {
        return tabMove;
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
        // AltGr counts as Ctrl and Alt, but types another character. Option+B types an integral sign
        const isPanelKey = key === "b" || (isMac && key === "\u222b");
        return isPanelKey && !press.shiftKey ? "toggleSidePanel" : null;
    }
    if (press.shiftKey) {
        return findShiftCommand(key);
    }
    switch (key) {
        case "f":
            return "find";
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
function findTabMove(press: KeyPress): TabMove | null {
    if (!press.ctrlKey || press.metaKey || press.altKey) {
        return null;
    }
    if (press.key === "Tab" && press.shiftKey) {
        return "newerTab";
    }
    if (press.key === "Tab") {
        return "olderTab";
    }
    if (press.key === "PageUp" && !press.shiftKey) {
        return "leftTab";
    }
    if (press.key === "PageDown" && !press.shiftKey) {
        return "rightTab";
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
