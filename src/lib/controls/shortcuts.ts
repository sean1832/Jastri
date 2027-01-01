import { IS_MAC } from "./shortcut-key";

/** Title that a command stands under in the list of shortcuts. */
export type ShortcutTitle = "File" | "Edit" | "Selected row" | "Search" | "Panels" | "Tabs" | "JSON";

/** A command, and the keys that run it. */
interface CommandShortcut {
    /** What the command does. */
    readonly label: string;
    readonly title: ShortcutTitle;
    /** Ways to press it, each joined by a plus. Menus and tooltips show the first. Ctrl stands for Cmd on a Mac. */
    readonly keys: readonly string[];
    /** Ways to press it on a Mac, taken as they are. For keys that differ in more than Cmd. */
    readonly macKeys?: readonly string[];
}

// Most keys are as in VS Code, https://code.visualstudio.com/docs/reference/default-keybindings
// One line for each command, in the order of the list on screen. A name is used only once in all four places
const SHORTCUTS = {
    /** Work everywhere. */
    file: {
        new: { label: "New file", title: "File", keys: ["Ctrl+N"] },
        open: { label: "Open file", title: "File", keys: ["Ctrl+O"] },
        save: { label: "Save", title: "File", keys: ["Ctrl+S"] },
        saveAs: { label: "Save as", title: "File", keys: ["Ctrl+Shift+S"] },
        close: { label: "Close tab", title: "File", keys: ["Ctrl+W"] },
        // the boxes for text have their own undo with the same keys, see text-box.ts
        undo: { label: "Undo", title: "Edit", keys: ["Ctrl+Z"] },
        redo: { label: "Redo", title: "Edit", keys: ["Ctrl+Y", "Ctrl+Shift+Z"] },
        find: { label: "Find", title: "Search", keys: ["Ctrl+F"] },
        replace: { label: "Replace", title: "Search", keys: ["Ctrl+H"], macKeys: ["Cmd+Alt+F"] }, // Cmd+H hides the app
        findNext: { label: "Next result", title: "Search", keys: ["F3"] },
        findPrevious: { label: "Previous result", title: "Search", keys: ["Shift+F3"] },
        toggleNavigationPanel: { label: "Outline and templates", title: "Panels", keys: ["Ctrl+B"] },
        toggleSidePanel: { label: "Side panel", title: "Panels", keys: ["Ctrl+Alt+B"] },
        toggleProblemsPanel: { label: "Problems", title: "Panels", keys: ["Ctrl+Shift+M"] },
        // Ctrl on a Mac too
        olderTab: { label: "Tab used before", title: "Tabs", keys: ["Ctrl+Tab"], macKeys: ["Ctrl+Tab"] },
        newerTab: { label: "Tab used after", title: "Tabs", keys: ["Ctrl+Shift+Tab"], macKeys: ["Ctrl+Shift+Tab"] },
        leftTab: { label: "Tab on the left", title: "Tabs", keys: ["Ctrl+PageUp"], macKeys: ["Ctrl+PageUp"] },
        rightTab: { label: "Tab on the right", title: "Tabs", keys: ["Ctrl+PageDown"], macKeys: ["Ctrl+PageDown"] },
        moveTabLeft: {
            label: "Move tab left",
            title: "Tabs",
            keys: ["Ctrl+Shift+PageUp"],
            macKeys: ["Ctrl+Shift+PageUp"],
        },
        moveTabRight: {
            label: "Move tab right",
            title: "Tabs",
            keys: ["Ctrl+Shift+PageDown"],
            macKeys: ["Ctrl+Shift+PageDown"],
        },
    },
    /** Work on the selected row of the form. */
    row: {
        rename: { label: "Rename", title: "Selected row", keys: ["F2"] }, // as in file lists
        copyValue: { label: "Copy value", title: "Selected row", keys: ["Ctrl+Shift+C"] }, // goes with Ctrl+C
        insertAbove: { label: "Insert above", title: "Selected row", keys: ["Ctrl+Shift+Enter"] },
        insertBelow: { label: "Insert below", title: "Selected row", keys: ["Ctrl+Enter"] },
        moveUp: { label: "Move up", title: "Selected row", keys: ["Alt+Up"] },
        moveDown: { label: "Move down", title: "Selected row", keys: ["Alt+Down"] },
        openMenu: { label: "Open the menu", title: "Selected row", keys: ["Ctrl+."] },
    },
    /** Work in the search bar. */
    search: {
        toggleCase: { label: "Match case", title: "Search", keys: ["Alt+C"], macKeys: ["Cmd+Alt+C"] },
        toggleWholeWord: { label: "Match whole word", title: "Search", keys: ["Alt+W"], macKeys: ["Cmd+Alt+W"] },
        replaceAll: { label: "Replace all", title: "Search", keys: ["Ctrl+Alt+Enter"], macKeys: ["Cmd+Enter"] },
    },
    /** Work in the JSON as text. Its editor finds the command by itself. */
    json: {
        collapse: { label: "Collapse", title: "JSON", keys: ["Ctrl+Shift+["], macKeys: ["Cmd+Alt+["] },
        expand: { label: "Expand", title: "JSON", keys: ["Ctrl+Shift+]"], macKeys: ["Cmd+Alt+]"] },
    },
} satisfies Record<string, Record<string, CommandShortcut>>;

/** Part of the app that takes the keys. */
export type ShortcutPlace = keyof typeof SHORTCUTS;

/** Command that works in a place. */
export type CommandIn<Place extends ShortcutPlace> = keyof (typeof SHORTCUTS)[Place];

/** Command for the shown file, its tab, or the panels. */
export type FileCommand = CommandIn<"file">;

/** Command with a keyboard shortcut. */
export type Command = { [Place in ShortcutPlace]: CommandIn<Place> }[ShortcutPlace];

/** Part of a key press that decides the command. */
export type KeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

const COMMANDS: Readonly<Record<Command, CommandShortcut>> = {
    ...SHORTCUTS.file,
    ...SHORTCUTS.row,
    ...SHORTCUTS.search,
    ...SHORTCUTS.json,
};

const PRESSED_NAMES: ReadonlyMap<string, string> = new Map([
    ["up", "arrowup"],
    ["down", "arrowdown"],
]);

// What a Mac types with Option and the letter. A new shortcut with Alt and a letter needs its own here
const OPTION_CHARACTERS: ReadonlyMap<string, string> = new Map([
    ["b", "\u222b"], // integral sign
    ["c", "\u00e7"], // c with a cedilla
    ["f", "\u0192"], // florin sign
    ["w", "\u2211"], // sum sign
]);

/**
 * Command of a key press.
 *
 * @param place - Part of the app that got the key press.
 * @param press - Key press.
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns Command. Null when the keys do nothing in this place.
 */
export function findCommand<Place extends ShortcutPlace>(
    place: Place,
    press: KeyPress,
    isMac: boolean = IS_MAC,
): CommandIn<Place> | null {
    const commands = Object.keys(SHORTCUTS[place]) as CommandIn<Place>[]; // Object.keys forgets the names
    const command = commands.find((candidate) => {
        return getShortcutKeys(candidate as Command, isMac).some((keys) => isPressed(keys, press, isMac));
    });
    return command ?? null;
}

/**
 * Ways to press a command, for showing on screen.
 *
 * @param command - Command.
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns Keys joined by a plus, such as "Ctrl+Shift+Z". At least one way.
 */
export function getShortcutKeys(command: Command, isMac: boolean = IS_MAC): readonly string[] {
    const { keys, macKeys } = COMMANDS[command];
    if (!isMac) {
        return keys;
    }
    return macKeys ?? keys.map((combination) => combination.replace("Ctrl", "Cmd"));
}

/**
 * Keys of a command for a menu or a tooltip.
 *
 * @param command - Command.
 * @returns Its first way to press, joined by a plus.
 */
export function getShortcutHint(command: Command): string {
    return getShortcutKeys(command)[0];
}

/**
 * Commands under a title of the list of shortcuts.
 *
 * @param title - Title.
 * @param isMac - Whether Cmd takes the place of Ctrl.
 * @returns What each one does, and its keys, in the order of the screen.
 */
export function listShortcuts(title: ShortcutTitle, isMac: boolean): { label: string; keys: readonly string[] }[] {
    const commands = Object.keys(COMMANDS) as Command[]; // Object.keys forgets the names
    return commands
        .filter((command) => COMMANDS[command].title === title)
        .map((command) => ({ label: COMMANDS[command].label, keys: getShortcutKeys(command, isMac) }));
}

function isPressed(keys: string, press: KeyPress, isMac: boolean): boolean {
    const held = keys.split("+");
    const key = held.pop()?.toLowerCase() ?? "";
    const isSign = /^[^a-z0-9]$/.test(key); // some keyboards need Shift to type a full stop
    if (!isSign && press.shiftKey !== held.includes("Shift")) {
        return false;
    }
    if (press.ctrlKey !== held.includes("Ctrl") || press.metaKey !== held.includes("Cmd")) {
        return false;
    }
    // AltGr counts as Ctrl and Alt, but types another character
    if (press.altKey !== held.includes("Alt")) {
        return false;
    }
    const pressedKey = press.key.toLowerCase(); // uppercase with Shift or Caps Lock
    if (pressedKey === (PRESSED_NAMES.get(key) ?? key)) {
        return true;
    }
    return isMac && press.altKey && pressedKey === OPTION_CHARACTERS.get(key);
}
