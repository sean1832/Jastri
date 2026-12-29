/** Row command with a keyboard shortcut. */
export type RowCommand = "rename" | "copyValue" | "openMenu" | "moveUp" | "moveDown";

/** Part of a key press that decides the command. */
export type RowKeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/**
 * Row command of a key press. F2 is as in file lists, Ctrl+Shift+C goes with Ctrl+C, the others are as in VS Code.
 *
 * @param press - Key press.
 * @returns Command, null when the keys are not a row shortcut.
 */
export function findRowCommand(press: RowKeyPress): RowCommand | null {
    const isCtrl = press.ctrlKey || press.metaKey;
    if (press.key === "F2" && !isCtrl && !press.altKey) {
        return "rename";
    }
    if (press.key.toLowerCase() === "c" && isCtrl && press.shiftKey && !press.altKey) {
        return "copyValue";
    }
    if (press.key === "." && isCtrl && !press.altKey) {
        return "openMenu";
    }
    if (press.key === "ArrowUp" && press.altKey && !isCtrl) {
        return "moveUp";
    }
    if (press.key === "ArrowDown" && press.altKey && !isCtrl) {
        return "moveDown";
    }
    return null;
}
