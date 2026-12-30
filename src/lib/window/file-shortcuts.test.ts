import { expect, test } from "vitest";
import { findFileCommand } from "./file-shortcuts";
import type { KeyPress } from "./file-shortcuts";

const plainPress: KeyPress = { key: "s", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

test("finds the command of each shortcut", () => {
    expect(findFileCommand({ ...plainPress, key: "n", ctrlKey: true }, false)).toBe("new");
    expect(findFileCommand({ ...plainPress, key: "o", ctrlKey: true }, false)).toBe("open");
    expect(findFileCommand({ ...plainPress, ctrlKey: true }, false)).toBe("save");
    expect(findFileCommand({ ...plainPress, key: "S", ctrlKey: true, shiftKey: true }, false)).toBe("saveAs");
    expect(findFileCommand({ ...plainPress, key: "w", ctrlKey: true }, false)).toBe("close");
    expect(findFileCommand({ ...plainPress, key: "z", ctrlKey: true }, false)).toBe("undo");
});

test("opens and closes the side panel as VS Code does", () => {
    const altPress = { ...plainPress, key: "b", altKey: true };
    expect(findFileCommand({ ...altPress, ctrlKey: true }, false)).toBe("toggleSidePanel");
    expect(findFileCommand({ ...altPress, key: "\u222b", metaKey: true }, true)).toBe("toggleSidePanel");
    expect(findFileCommand({ ...altPress, key: "{", ctrlKey: true }, false)).toBeNull(); // typed with AltGr
});

test("opens and closes the panel at the left as VS Code does", () => {
    const press = { ...plainPress, key: "b" };
    expect(findFileCommand({ ...press, ctrlKey: true }, false)).toBe("toggleNavigationPanel");
    expect(findFileCommand({ ...press, metaKey: true }, true)).toBe("toggleNavigationPanel");
    expect(findFileCommand({ ...press, ctrlKey: true }, true)).toBeNull(); // moves the cursor back on a Mac
});

test("opens and closes the problems panel as VS Code does", () => {
    const shiftPress = { ...plainPress, key: "M", shiftKey: true };
    expect(findFileCommand({ ...shiftPress, ctrlKey: true }, false)).toBe("toggleProblemsPanel");
    expect(findFileCommand({ ...shiftPress, metaKey: true }, true)).toBe("toggleProblemsPanel");
    expect(findFileCommand({ ...plainPress, key: "m", ctrlKey: true }, false)).toBeNull();
});

test("searches as VS Code does", () => {
    const f3Press = { ...plainPress, key: "F3" };
    expect(findFileCommand({ ...plainPress, key: "f", ctrlKey: true }, false)).toBe("find");
    expect(findFileCommand({ ...plainPress, key: "f", metaKey: true }, true)).toBe("find");
    expect(findFileCommand(f3Press, false)).toBe("findNext");
    expect(findFileCommand({ ...f3Press, shiftKey: true }, false)).toBe("findPrevious");
    expect(findFileCommand({ ...f3Press, ctrlKey: true }, false)).toBeNull();
});

test("opens the replace row as VS Code does", () => {
    const optionPress = { ...plainPress, metaKey: true, altKey: true };
    expect(findFileCommand({ ...plainPress, key: "h", ctrlKey: true }, false)).toBe("replace");
    expect(findFileCommand({ ...optionPress, key: "\u0192" }, true)).toBe("replace");
    expect(findFileCommand({ ...plainPress, key: "h", metaKey: true }, true)).toBeNull(); // hides the app
});

test("redoes with both common shortcuts", () => {
    expect(findFileCommand({ ...plainPress, key: "y", ctrlKey: true }, false)).toBe("redo");
    expect(findFileCommand({ ...plainPress, key: "Z", ctrlKey: true, shiftKey: true }, false)).toBe("redo");
});

test("saves with Caps Lock on", () => {
    expect(findFileCommand({ ...plainPress, key: "S", ctrlKey: true }, false)).toBe("save");
});

test("uses Cmd on a Mac and leaves Ctrl to the system", () => {
    expect(findFileCommand({ ...plainPress, metaKey: true }, true)).toBe("save");
    expect(findFileCommand({ ...plainPress, key: "n", ctrlKey: true }, true)).toBeNull();
});

test.each([false, true])("moves between tabs with Ctrl on any system, on a Mac: %s", (isMac) => {
    const ctrlPress = { ...plainPress, ctrlKey: true };
    expect(findFileCommand({ ...ctrlPress, key: "Tab" }, isMac)).toBe("olderTab");
    expect(findFileCommand({ ...ctrlPress, key: "Tab", shiftKey: true }, isMac)).toBe("newerTab");
    expect(findFileCommand({ ...ctrlPress, key: "PageUp" }, isMac)).toBe("leftTab");
    expect(findFileCommand({ ...ctrlPress, key: "PageDown" }, isMac)).toBe("rightTab");
    expect(findFileCommand({ ...plainPress, key: "Tab" }, isMac)).toBeNull();
});

test.each([false, true])("moves the tab itself with Shift as well, on a Mac: %s", (isMac) => {
    const shiftPress = { ...plainPress, ctrlKey: true, shiftKey: true };
    expect(findFileCommand({ ...shiftPress, key: "PageUp" }, isMac)).toBe("moveTabLeft");
    expect(findFileCommand({ ...shiftPress, key: "PageDown" }, isMac)).toBe("moveTabRight");
    expect(findFileCommand({ ...shiftPress, key: "PageDown", ctrlKey: false }, isMac)).toBeNull(); // selects text
});

test("leaves typing alone", () => {
    expect(findFileCommand(plainPress, false)).toBeNull();
    expect(findFileCommand({ ...plainPress, ctrlKey: true, altKey: true }, false)).toBeNull(); // AltGr
});
