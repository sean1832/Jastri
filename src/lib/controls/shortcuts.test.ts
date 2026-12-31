import { expect, test } from "vitest";
import { findCommand, getShortcutKeys, listShortcuts } from "./shortcuts";
import type { KeyPress } from "./shortcuts";

const plainPress: KeyPress = { key: "s", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
const f2Press: KeyPress = { ...plainPress, key: "F2" };

test("shows Cmd for Ctrl on a Mac, except where the keys differ", () => {
    expect(getShortcutKeys("redo", false)).toEqual(["Ctrl+Y", "Ctrl+Shift+Z"]);
    expect(getShortcutKeys("redo", true)).toEqual(["Cmd+Y", "Cmd+Shift+Z"]);
    expect(getShortcutKeys("replace", true)).toEqual(["Cmd+Alt+F"]);
    expect(getShortcutKeys("olderTab", true)).toEqual(["Ctrl+Tab"]);
});

// what a Mac types with Option and a letter
const OPTION_LETTERS = new Map([
    ["b", "\u222b"],
    ["c", "\u00e7"],
    ["f", "\u0192"],
    ["w", "\u2211"],
]);

function buildPress(keys: string, isMac: boolean): KeyPress {
    const parts = keys.split("+");
    const key = parts.at(-1) ?? "";
    const press = {
        key: key.replace(/^(Up|Down)$/, "Arrow$1"),
        ctrlKey: parts.includes("Ctrl"),
        metaKey: parts.includes("Cmd"),
        shiftKey: parts.includes("Shift"),
        altKey: parts.includes("Alt"),
    };
    if (!isMac || !press.altKey || !/^[A-Z]$/.test(key)) {
        return press;
    }
    const character = OPTION_LETTERS.get(key.toLowerCase());
    if (character === undefined) {
        throw new Error(`The character of Option+${key} must be here and in shortcuts.ts.`);
    }
    return { ...press, key: character };
}

test.each([
    ["Windows and Linux", false],
    ["macOS", true],
])("runs a command with each of the keys on the list on %s", (_name, isMac) => {
    const titles = ["File", "Edit", "Selected row", "Search", "Panels", "Tabs"] as const; // the editor runs those of the JSON
    const shortcuts = titles.flatMap((title) => listShortcuts(title, isMac));
    for (const { label, keys } of shortcuts) {
        for (const combination of keys) {
            const press = buildPress(combination, isMac);
            const command =
                findCommand("file", press, isMac) ??
                findCommand("row", press, isMac) ??
                findCommand("search", press, isMac);
            expect(command, `${combination} of ${label}`).not.toBeNull();
            expect(command && getShortcutKeys(command, isMac), label).toEqual(keys);
        }
    }
});

test("lists the commands of one title with their keys", () => {
    expect(listShortcuts("JSON", false)).toEqual([
        { label: "Collapse", keys: ["Ctrl+Shift+["] },
        { label: "Expand", keys: ["Ctrl+Shift+]"] },
    ]);
});

test("finds the command of a file", () => {
    expect(findCommand("file", { ...plainPress, key: "n", ctrlKey: true }, false)).toBe("new");
    expect(findCommand("file", { ...plainPress, key: "o", ctrlKey: true }, false)).toBe("open");
    expect(findCommand("file", { ...plainPress, ctrlKey: true }, false)).toBe("save");
    expect(findCommand("file", { ...plainPress, key: "S", ctrlKey: true, shiftKey: true }, false)).toBe("saveAs");
    expect(findCommand("file", { ...plainPress, key: "w", ctrlKey: true }, false)).toBe("close");
    expect(findCommand("file", { ...plainPress, key: "z", ctrlKey: true }, false)).toBe("undo");
});

test("opens and closes the side panel as VS Code does", () => {
    const altPress = { ...plainPress, key: "b", altKey: true };
    expect(findCommand("file", { ...altPress, ctrlKey: true }, false)).toBe("toggleSidePanel");
    expect(findCommand("file", { ...altPress, key: "\u222b", metaKey: true }, true)).toBe("toggleSidePanel");
    expect(findCommand("file", { ...altPress, key: "{", ctrlKey: true }, false)).toBeNull(); // typed with AltGr
});

test("opens and closes the panel at the left as VS Code does", () => {
    const press = { ...plainPress, key: "b" };
    expect(findCommand("file", { ...press, ctrlKey: true }, false)).toBe("toggleNavigationPanel");
    expect(findCommand("file", { ...press, metaKey: true }, true)).toBe("toggleNavigationPanel");
    expect(findCommand("file", { ...press, ctrlKey: true }, true)).toBeNull(); // moves the cursor back on a Mac
});

test("opens and closes the problems panel as VS Code does", () => {
    const shiftPress = { ...plainPress, key: "M", shiftKey: true };
    expect(findCommand("file", { ...shiftPress, ctrlKey: true }, false)).toBe("toggleProblemsPanel");
    expect(findCommand("file", { ...shiftPress, metaKey: true }, true)).toBe("toggleProblemsPanel");
    expect(findCommand("file", { ...plainPress, key: "m", ctrlKey: true }, false)).toBeNull();
});

test("searches as VS Code does", () => {
    const f3Press = { ...plainPress, key: "F3" };
    expect(findCommand("file", { ...plainPress, key: "f", ctrlKey: true }, false)).toBe("find");
    expect(findCommand("file", { ...plainPress, key: "f", metaKey: true }, true)).toBe("find");
    expect(findCommand("file", f3Press, false)).toBe("findNext");
    expect(findCommand("file", { ...f3Press, shiftKey: true }, false)).toBe("findPrevious");
    expect(findCommand("file", { ...f3Press, ctrlKey: true }, false)).toBeNull();
});

test("opens the replace row as VS Code does", () => {
    const optionPress = { ...plainPress, metaKey: true, altKey: true };
    expect(findCommand("file", { ...plainPress, key: "h", ctrlKey: true }, false)).toBe("replace");
    expect(findCommand("file", { ...optionPress, key: "\u0192" }, true)).toBe("replace");
    expect(findCommand("file", { ...plainPress, key: "h", metaKey: true }, true)).toBeNull(); // hides the app
});

test("redoes with both common shortcuts", () => {
    expect(findCommand("file", { ...plainPress, key: "y", ctrlKey: true }, false)).toBe("redo");
    expect(findCommand("file", { ...plainPress, key: "Z", ctrlKey: true, shiftKey: true }, false)).toBe("redo");
});

test("saves with Caps Lock on", () => {
    expect(findCommand("file", { ...plainPress, key: "S", ctrlKey: true }, false)).toBe("save");
});

test("uses Cmd on a Mac and leaves Ctrl to the system", () => {
    expect(findCommand("file", { ...plainPress, metaKey: true }, true)).toBe("save");
    expect(findCommand("file", { ...plainPress, key: "n", ctrlKey: true }, true)).toBeNull();
});

test.each([false, true])("moves between tabs with Ctrl on any system, on a Mac: %s", (isMac) => {
    const ctrlPress = { ...plainPress, ctrlKey: true };
    expect(findCommand("file", { ...ctrlPress, key: "Tab" }, isMac)).toBe("olderTab");
    expect(findCommand("file", { ...ctrlPress, key: "Tab", shiftKey: true }, isMac)).toBe("newerTab");
    expect(findCommand("file", { ...ctrlPress, key: "PageUp" }, isMac)).toBe("leftTab");
    expect(findCommand("file", { ...ctrlPress, key: "PageDown" }, isMac)).toBe("rightTab");
    expect(findCommand("file", { ...plainPress, key: "Tab" }, isMac)).toBeNull();
});

test.each([false, true])("moves the tab itself with Shift as well, on a Mac: %s", (isMac) => {
    const shiftPress = { ...plainPress, ctrlKey: true, shiftKey: true };
    expect(findCommand("file", { ...shiftPress, key: "PageUp" }, isMac)).toBe("moveTabLeft");
    expect(findCommand("file", { ...shiftPress, key: "PageDown" }, isMac)).toBe("moveTabRight");
    expect(findCommand("file", { ...shiftPress, key: "PageDown", ctrlKey: false }, isMac)).toBeNull(); // selects text
});

test("leaves typing alone", () => {
    expect(findCommand("file", plainPress, false)).toBeNull();
    expect(findCommand("file", { ...plainPress, ctrlKey: true, altKey: true }, false)).toBeNull(); // AltGr
});

test("finds the command of a row", () => {
    expect(findCommand("row", f2Press, false)).toBe("rename");
    expect(findCommand("row", { ...f2Press, key: "C", ctrlKey: true, shiftKey: true }, false)).toBe("copyValue");
    expect(findCommand("row", { ...f2Press, key: ".", ctrlKey: true }, false)).toBe("openMenu");
    expect(findCommand("row", { ...f2Press, key: ".", metaKey: true }, true)).toBe("openMenu");
    expect(findCommand("row", { ...f2Press, key: "ArrowUp", altKey: true }, false)).toBe("moveUp");
    expect(findCommand("row", { ...f2Press, key: "ArrowDown", altKey: true }, false)).toBe("moveDown");
});

test("leaves typing and other shortcuts in a row alone", () => {
    expect(findCommand("row", { ...f2Press, key: "." }, false)).toBeNull();
    expect(findCommand("row", { ...f2Press, key: "c", ctrlKey: true }, false)).toBeNull();
    expect(findCommand("row", { ...f2Press, key: "C", shiftKey: true }, false)).toBeNull();
    expect(findCommand("row", { ...f2Press, key: "ArrowUp" }, false)).toBeNull();
    expect(findCommand("row", { ...f2Press, key: "ArrowUp", altKey: true, ctrlKey: true }, false)).toBeNull();
});

test("types a full stop with Shift where the keyboard needs it", () => {
    expect(findCommand("row", { ...plainPress, key: ".", ctrlKey: true, shiftKey: true }, false)).toBe("openMenu");
});

test("finds the commands of the search bar", () => {
    const altPress = { ...plainPress, altKey: true };
    expect(findCommand("search", { ...altPress, key: "c" }, false)).toBe("toggleCase");
    expect(findCommand("search", { ...altPress, key: "\u00e7", metaKey: true }, true)).toBe("toggleCase");
    expect(findCommand("search", { ...altPress, key: "W" }, false)).toBe("toggleWholeWord");
    expect(findCommand("search", { ...altPress, key: "\u2211", metaKey: true }, true)).toBe("toggleWholeWord");
    expect(findCommand("search", { ...altPress, key: "Enter", ctrlKey: true }, false)).toBe("replaceAll");
    expect(findCommand("search", { ...plainPress, key: "Enter", metaKey: true }, true)).toBe("replaceAll");
    expect(findCommand("search", { ...plainPress, key: "Enter" }, false)).toBeNull();
});

test("finds a command only in its own place", () => {
    expect(findCommand("file", f2Press, false)).toBeNull();
    expect(findCommand("row", { ...plainPress, ctrlKey: true }, false)).toBeNull();
});
