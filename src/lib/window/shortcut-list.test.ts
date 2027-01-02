import { expect, test } from "vitest";
import { buildShortcutGroups, filterShortcutGroups } from "./shortcut-list";

// Insert below in a row, Finish a formula in its box, and on a Mac Replace all in the search bar. F2 renames in a row
// and in a formula. Each place takes only its own keys
const SHARED_KEYS = ["Ctrl+Enter", "Cmd+Enter", "F2"];

test.each([
    ["Windows and Linux", false],
    ["macOS", true],
])("gives no keys to two commands on %s", (_name, isMac) => {
    const shortcuts = buildShortcutGroups(isMac).flatMap(({ shortcuts }) => shortcuts);
    const labels = new Map<string, string>();
    for (const { label, keys } of shortcuts) {
        for (const combination of keys.filter((combination) => !SHARED_KEYS.includes(combination))) {
            expect(labels.get(combination), `${combination} of ${label}`).toBeUndefined();
            labels.set(combination, label);
        }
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
