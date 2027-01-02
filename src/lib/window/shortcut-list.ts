import { IS_MAC } from "../controls/shortcut-key";
import { listShortcuts } from "../controls/shortcuts";
import type { ShortcutTitle } from "../controls/shortcuts";

/** Keys that do something, for showing on screen. */
export interface Shortcut {
    /** What the keys do. */
    readonly label: string;
    /** Ways to press it, each joined by a plus, such as "Ctrl+Shift+Z". */
    readonly keys: readonly string[];
}

/** Shortcuts that work in the same place. */
export interface ShortcutGroup {
    readonly title: ShortcutTitle;
    readonly shortcuts: readonly Shortcut[];
}

/**
 * All shortcuts of the app: the commands of `shortcuts.ts`, and the keys that never change.
 *
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns Groups in the order of the screen.
 */
export function buildShortcutGroups(isMac: boolean = IS_MAC): ShortcutGroup[] {
    const held = isMac ? "Cmd" : "Ctrl";
    const exit: Shortcut = { label: "Exit", keys: [isMac ? "Cmd+Q" : "Alt+F4"] }; // the system closes the app
    const finishFormula: Shortcut = { label: "Finish a formula", keys: [`${held}+Enter`] };
    const renameInFormula: Shortcut = { label: "Rename a field in a formula", keys: ["F2"] };
    const plainRowKeys: Shortcut[] = [
        { label: "Select the row above", keys: ["Up"] },
        { label: "Select the row below", keys: ["Down"] },
        { label: "Select more rows", keys: ["Shift+Up", "Shift+Down"] },
        { label: "Select up to a row", keys: ["Shift+Click"] },
        { label: "Add a row to the selected ones, or take it out", keys: [`${held}+Click`] },
        { label: "Open or close, or go into the box", keys: ["Enter", "Space"] },
        { label: "Go to the name", keys: ["Left"] },
        { label: "Go to the content", keys: ["Right"] },
        { label: "Go back to the row", keys: ["Escape"] },
        { label: "Cut", keys: [`${held}+X`] },
        { label: "Copy", keys: [`${held}+C`] },
        { label: "Paste", keys: [`${held}+V`] },
        { label: "Remove", keys: ["Del"] },
    ];
    return [
        { title: "File", shortcuts: [...listShortcuts("File", isMac), exit] },
        { title: "Edit", shortcuts: [...listShortcuts("Edit", isMac), finishFormula, renameInFormula] },
        { title: "Selected row", shortcuts: [...plainRowKeys, ...listShortcuts("Selected row", isMac)] },
        { title: "Search", shortcuts: listShortcuts("Search", isMac) },
        { title: "Panels", shortcuts: listShortcuts("Panels", isMac) },
        { title: "Tabs", shortcuts: listShortcuts("Tabs", isMac) },
        { title: "JSON", shortcuts: listShortcuts("JSON", isMac) },
    ];
}

/**
 * Shortcuts that hold every word of a text, in the label, the keys, or the title of the group.
 *
 * @param groups - Groups to look through.
 * @param text - Words in any order and case. An empty text keeps all.
 * @returns Groups with what is left. Those without any are gone.
 */
export function filterShortcutGroups(groups: readonly ShortcutGroup[], text: string): ShortcutGroup[] {
    const words = text.toLowerCase().split(/\s+/);
    const foundGroups = groups.map(({ title, shortcuts }) => ({
        title,
        shortcuts: shortcuts.filter(({ label, keys }) => {
            const searched = [title, label, ...keys].join(" ").toLowerCase();
            return words.every((word) => searched.includes(word));
        }),
    }));
    return foundGroups.filter(({ shortcuts }) => shortcuts.length > 0);
}
