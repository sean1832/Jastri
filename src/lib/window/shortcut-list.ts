import { IS_MAC } from "../controls/shortcut-key";

/** Keys that do something, for showing on screen. */
export interface Shortcut {
    /** What the keys do. */
    readonly label: string;
    /** Ways to press it, each joined by a plus, such as "Ctrl+Shift+Z". */
    readonly keys: readonly string[];
}

/** Shortcuts that work in the same place. */
export interface ShortcutGroup {
    readonly title: string;
    readonly shortcuts: readonly Shortcut[];
}

/**
 * All shortcuts of the app. A test presses those of `file-shortcuts.ts` and `row-shortcuts.ts`.
 *
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns Groups in the order of the screen.
 */
export function buildShortcutGroups(isMac: boolean = IS_MAC): ShortcutGroup[] {
    const held = isMac ? "Cmd" : "Ctrl";
    return [
        {
            title: "File",
            shortcuts: [
                { label: "New file", keys: [`${held}+N`] },
                { label: "Open file", keys: [`${held}+O`] },
                { label: "Save", keys: [`${held}+S`] },
                { label: "Save as", keys: [`${held}+Shift+S`] },
                { label: "Close tab", keys: [`${held}+W`] },
                { label: "Exit", keys: [isMac ? "Cmd+Q" : "Alt+F4"] },
            ],
        },
        {
            title: "Edit",
            shortcuts: [
                { label: "Undo", keys: [`${held}+Z`] },
                { label: "Redo", keys: [`${held}+Y`, `${held}+Shift+Z`] },
            ],
        },
        {
            title: "Selected row",
            shortcuts: [
                { label: "Select the row above", keys: ["Up"] },
                { label: "Select the row below", keys: ["Down"] },
                { label: "Open or close, or go into the box", keys: ["Enter", "Space"] },
                { label: "Go to the name", keys: ["Left"] },
                { label: "Go to the content", keys: ["Right"] },
                { label: "Go back to the row", keys: ["Escape"] },
                { label: "Rename", keys: ["F2"] },
                { label: "Cut", keys: [`${held}+X`] },
                { label: "Copy", keys: [`${held}+C`] },
                { label: "Copy value", keys: [`${held}+Shift+C`] },
                { label: "Paste", keys: [`${held}+V`] },
                { label: "Move up", keys: ["Alt+Up"] },
                { label: "Move down", keys: ["Alt+Down"] },
                { label: "Open the menu", keys: [`${held}+.`] },
                { label: "Remove", keys: ["Del"] },
            ],
        },
        {
            title: "Search",
            shortcuts: [
                { label: "Find", keys: [`${held}+F`] },
                { label: "Replace", keys: [isMac ? "Cmd+Alt+F" : "Ctrl+H"] },
                { label: "Next result", keys: ["F3"] },
                { label: "Previous result", keys: ["Shift+F3"] },
                { label: "Match case", keys: [isMac ? "Cmd+Alt+C" : "Alt+C"] },
                { label: "Match whole word", keys: [isMac ? "Cmd+Alt+W" : "Alt+W"] },
                { label: "Replace all", keys: [isMac ? "Cmd+Enter" : "Ctrl+Alt+Enter"] },
            ],
        },
        {
            title: "Panels",
            shortcuts: [
                { label: "Outline and templates", keys: [`${held}+B`] },
                { label: "Side panel", keys: [`${held}+Alt+B`] },
                { label: "Problems", keys: [`${held}+Shift+M`] },
            ],
        },
        {
            title: "Tabs", // Ctrl on a Mac too
            shortcuts: [
                { label: "Tab used before", keys: ["Ctrl+Tab"] },
                { label: "Tab used after", keys: ["Ctrl+Shift+Tab"] },
                { label: "Tab on the left", keys: ["Ctrl+PageUp"] },
                { label: "Tab on the right", keys: ["Ctrl+PageDown"] },
                { label: "Move tab left", keys: ["Ctrl+Shift+PageUp"] },
                { label: "Move tab right", keys: ["Ctrl+Shift+PageDown"] },
            ],
        },
        {
            title: "JSON",
            shortcuts: [
                { label: "Collapse", keys: [isMac ? "Cmd+Alt+[" : "Ctrl+Shift+["] },
                { label: "Expand", keys: [isMac ? "Cmd+Alt+]" : "Ctrl+Shift+]"] },
            ],
        },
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
