import { version } from "../../../package.json";
import type { BarMenu } from "../controls/MenuBar.svelte";
import type { MenuGroups, MenuItem } from "../controls/MenuEntries.svelte";
import { IS_MAC, SHORTCUT_KEY } from "../controls/shortcut-key";
import type { RecentFile } from "../disk/recent-files";
import type { ThemeChoice } from "../disk/window-theme";
import type { FileCommand } from "./file-shortcuts";
import type { OpenFile } from "./open-file.svelte";
import { splitPath } from "./path-parts";

/** What the menus show and do. */
export interface TitleBarMenuOptions {
    /** File on screen. Null while the start screen shows. */
    readonly file: Pick<OpenFile, "canUndo" | "canRedo" | "canSave"> | null;
    /** Newest first. */
    readonly recentFiles: readonly RecentFile[];
    readonly theme: ThemeChoice;
    readonly onRun: (command: FileCommand) => void;
    /** Receives the path of a recent file. */
    readonly onOpen: (path: string) => void;
    readonly onChangeTheme: (theme: ThemeChoice) => void;
    readonly onExit: () => void;
    readonly onShowProjectPage: () => void;
}

const THEMES: readonly { readonly label: string; readonly choice: ThemeChoice }[] = [
    { label: "System", choice: "system" },
    { label: "Light", choice: "light" },
    { label: "Dark", choice: "dark" },
];

/**
 * Menus of the title bar.
 *
 * @param options - What the menus show and do.
 * @returns File, Edit, View, and Help.
 */
export function buildTitleBarMenus(options: TitleBarMenuOptions): BarMenu[] {
    const { file, onRun } = options;
    const hasNoFile = file === null;
    return [
        {
            label: "File",
            groups: [
                [
                    { label: "New", hint: `${SHORTCUT_KEY}+N`, onSelect: () => onRun("new") },
                    { label: "Open...", hint: `${SHORTCUT_KEY}+O`, onSelect: () => onRun("open") },
                    { label: "Open recent", groups: buildRecentGroups(options) },
                ],
                [
                    {
                        label: "Save",
                        hint: `${SHORTCUT_KEY}+S`,
                        isDisabled: !file?.canSave,
                        onSelect: () => onRun("save"),
                    },
                    {
                        label: "Save as...",
                        hint: `${SHORTCUT_KEY}+Shift+S`,
                        isDisabled: hasNoFile,
                        onSelect: () => onRun("saveAs"),
                    },
                ],
                [
                    {
                        label: "Close tab",
                        hint: `${SHORTCUT_KEY}+W`,
                        isDisabled: hasNoFile,
                        onSelect: () => onRun("close"),
                    },
                    { label: "Exit", hint: IS_MAC ? "Cmd+Q" : "Alt+F4", onSelect: options.onExit },
                ],
            ],
        },
        {
            label: "Edit",
            groups: [
                [
                    {
                        label: "Undo",
                        hint: `${SHORTCUT_KEY}+Z`,
                        isDisabled: !file?.canUndo,
                        onSelect: () => onRun("undo"),
                    },
                    {
                        label: "Redo",
                        hint: `${SHORTCUT_KEY}+Y`,
                        isDisabled: !file?.canRedo,
                        onSelect: () => onRun("redo"),
                    },
                ],
                [
                    {
                        label: "Find",
                        hint: `${SHORTCUT_KEY}+F`,
                        isDisabled: hasNoFile,
                        onSelect: () => onRun("find"),
                    },
                    {
                        label: "Replace",
                        hint: IS_MAC ? "Cmd+Alt+F" : "Ctrl+H",
                        isDisabled: hasNoFile,
                        onSelect: () => onRun("replace"),
                    },
                ],
            ],
        },
        {
            label: "View",
            groups: [[{ label: "Theme", groups: buildThemeGroups(options) }]],
        },
        {
            label: "Help",
            groups: [
                [{ label: "GitHub page", onSelect: options.onShowProjectPage }],
                [{ label: `Version ${version}`, isDisabled: true, onSelect: () => {} }],
            ],
        },
    ];
}

function buildThemeGroups({ theme, onChangeTheme }: TitleBarMenuOptions): MenuGroups {
    const items = THEMES.map(({ label, choice }): MenuItem => {
        return { label, isChecked: choice === theme, onSelect: () => onChangeTheme(choice) };
    });
    return [items];
}

function buildRecentGroups({ recentFiles, onOpen }: TitleBarMenuOptions): MenuGroups {
    if (recentFiles.length === 0) {
        return [[{ label: "No recent files", isDisabled: true, onSelect: () => {} }]];
    }
    const items = recentFiles.map(({ path }): MenuItem => {
        const { name, folder } = splitPath(path);
        return { label: name, hint: folder, onSelect: () => onOpen(path) };
    });
    return [items];
}
