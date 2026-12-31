import { expect, test } from "vitest";
import { findRowCommand } from "../form/row-shortcuts";
import type { RowCommand } from "../form/row-shortcuts";
import { findFileCommand } from "./file-shortcuts";
import type { FileCommand, KeyPress } from "./file-shortcuts";
import { buildShortcutGroups, filterShortcutGroups } from "./shortcut-list";
import type { ShortcutGroup } from "./shortcut-list";

// a new command does not compile until it is here, and does not pass until it is on the list
const FILE_LABELS: Record<FileCommand, string> = {
    new: "New file",
    open: "Open file",
    save: "Save",
    saveAs: "Save as",
    close: "Close tab",
    undo: "Undo",
    redo: "Redo",
    find: "Find",
    replace: "Replace",
    findNext: "Next result",
    findPrevious: "Previous result",
    toggleSidePanel: "Side panel",
    toggleNavigationPanel: "Outline and templates",
    toggleProblemsPanel: "Problems",
    moveTabLeft: "Move tab left",
    moveTabRight: "Move tab right",
    olderTab: "Tab used before",
    newerTab: "Tab used after",
    leftTab: "Tab on the left",
    rightTab: "Tab on the right",
};

const ROW_LABELS: Record<RowCommand, string> = {
    rename: "Rename",
    copyValue: "Copy value",
    openMenu: "Open the menu",
    moveUp: "Move up",
    moveDown: "Move down",
};

const KEY_NAMES = new Map([
    ["Up", "ArrowUp"],
    ["Down", "ArrowDown"],
]);

function findPresses(groups: readonly ShortcutGroup[], label: string): KeyPress[] {
    const shortcut = groups.flatMap(({ shortcuts }) => shortcuts).find((candidate) => candidate.label === label);
    if (shortcut === undefined) {
        throw new Error(`${label} must be on the list.`);
    }
    return shortcut.keys.map((combination) => {
        const parts = combination.split("+");
        const key = parts.at(-1) ?? "";
        return {
            key: KEY_NAMES.get(key) ?? key,
            ctrlKey: parts.includes("Ctrl"),
            metaKey: parts.includes("Cmd"),
            shiftKey: parts.includes("Shift"),
            altKey: parts.includes("Alt"),
        };
    });
}

test.each([
    ["Windows and Linux", false],
    ["macOS", true],
])("lists the keys that work on %s", (_name, isMac) => {
    const groups = buildShortcutGroups(isMac);
    for (const [command, label] of Object.entries(FILE_LABELS)) {
        const commands = findPresses(groups, label).map((press) => findFileCommand(press, isMac));
        expect(new Set(commands), label).toEqual(new Set([command]));
    }
    for (const [command, label] of Object.entries(ROW_LABELS)) {
        const commands = findPresses(groups, label).map((press) => findRowCommand(press));
        expect(new Set(commands), label).toEqual(new Set([command]));
    }
});

test("finds shortcuts by what they do and by their keys", () => {
    const groups = buildShortcutGroups(false);
    const findLabels = (text: string): string[] => {
        return filterShortcutGroups(groups, text).flatMap(({ shortcuts }) => shortcuts.map(({ label }) => label));
    };

    expect(findLabels("save")).toEqual(["Save", "Save as"]);
    expect(findLabels("ctrl+shift+s")).toEqual(["Save as"]);
    expect(findLabels("tab MOVE")).toEqual(["Move tab left", "Move tab right"]);
    expect(findLabels("nothing like this")).toEqual([]);
    expect(filterShortcutGroups(groups, "")).toEqual(groups);
});
