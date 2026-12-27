import { expect, test } from "vitest";
import { findFileCommand } from "./file-shortcuts";
import type { KeyPress } from "./file-shortcuts";

const plainPress: KeyPress = { key: "s", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

test("finds the command of each shortcut", () => {
    expect(findFileCommand({ ...plainPress, key: "n", ctrlKey: true }, false)).toBe("new");
    expect(findFileCommand({ ...plainPress, key: "o", ctrlKey: true }, false)).toBe("open");
    expect(findFileCommand({ ...plainPress, ctrlKey: true }, false)).toBe("save");
    expect(findFileCommand({ ...plainPress, key: "S", ctrlKey: true, shiftKey: true }, false)).toBe("saveAs");
});

test("saves with Caps Lock on", () => {
    expect(findFileCommand({ ...plainPress, key: "S", ctrlKey: true }, false)).toBe("save");
});

test("uses Cmd on a Mac and leaves Ctrl to the system", () => {
    expect(findFileCommand({ ...plainPress, metaKey: true }, true)).toBe("save");
    expect(findFileCommand({ ...plainPress, key: "n", ctrlKey: true }, true)).toBeNull();
});

test("leaves typing alone", () => {
    expect(findFileCommand(plainPress, false)).toBeNull();
    expect(findFileCommand({ ...plainPress, ctrlKey: true, altKey: true }, false)).toBeNull(); // AltGr
});
