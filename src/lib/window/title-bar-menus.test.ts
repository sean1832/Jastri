import { expect, test } from "vitest";
import type { MenuItem } from "../controls/MenuEntries.svelte";
import { buildTitleBarMenus } from "./title-bar-menus";
import type { TitleBarMenuOptions } from "./title-bar-menus";

function findItem(changes: Partial<TitleBarMenuOptions>, menuLabel: string, path: readonly string[]): MenuItem {
    const options: TitleBarMenuOptions = {
        file: null,
        recentFiles: [],
        theme: "system",
        isNavigationPanelOpen: false,
        isSidePanelOpen: false,
        isProblemsPanelOpen: false,
        onRun: () => {},
        onOpen: () => {},
        onChangeView: () => {},
        onChangeTheme: () => {},
        onExit: () => {},
        onShowShortcuts: () => {},
        onReportIssue: () => {},
        onShowProjectPage: () => {},
        onShowAbout: () => {},
        ...changes,
    };
    let groups = buildTitleBarMenus(options).find(({ label }) => label === menuLabel)?.groups ?? [];
    for (const label of path) {
        const entry = groups.flat().find((candidate) => candidate.label === label);
        if (entry === undefined) {
            throw new Error(`${label} must be in the menu.`);
        }
        if (!("groups" in entry)) {
            return entry;
        }
        groups = entry.groups;
    }
    throw new Error("The path must end at an item.");
}

test("turns off what needs a file while none is shown", () => {
    expect(findItem({}, "File", ["Save"]).isDisabled).toBe(true);
    expect(findItem({}, "File", ["Save as..."]).isDisabled).toBe(true);
    expect(findItem({}, "File", ["Close tab"]).isDisabled).toBe(true);
    expect(findItem({}, "Edit", ["Undo"]).isDisabled).toBe(true);
    expect(findItem({}, "Edit", ["Find"]).isDisabled).toBe(true);
    expect(findItem({}, "Edit", ["Replace"]).isDisabled).toBe(true);
    expect(findItem({}, "View", ["JSON"]).isDisabled).toBe(true);
    expect(findItem({}, "View", ["Outline and templates"]).isDisabled).toBe(true);
    expect(findItem({}, "File", ["Open..."]).isDisabled).toBeFalsy();
});

test("follows what the shown file can do", () => {
    const file = { canUndo: true, canRedo: false, canSave: true, view: "form" } as const;

    expect(findItem({ file }, "File", ["Save"]).isDisabled).toBe(false);
    expect(findItem({ file }, "Edit", ["Undo"]).isDisabled).toBe(false);
    expect(findItem({ file }, "Edit", ["Redo"]).isDisabled).toBe(true);
});

test("opens a recent file by its path", () => {
    const recentFiles = [{ path: "D:/sites/cafe/menu.json", openedAt: "2026-12-28T00:00:00.000Z" }];
    const openedPaths: string[] = [];

    const item = findItem({ recentFiles, onOpen: (path) => openedPaths.push(path) }, "File", [
        "Open recent",
        "menu.json",
    ]);
    item.onSelect();

    expect(item.hint).toBe("D:/sites/cafe");
    expect(openedPaths).toEqual(["D:/sites/cafe/menu.json"]);
});

test("marks how the file shows, and changes to another way", () => {
    const pickedViews: string[] = [];
    const file = { canUndo: false, canRedo: false, canSave: false, view: "both" } as const;
    const changes: Partial<TitleBarMenuOptions> = { file, onChangeView: (view) => pickedViews.push(view) };

    expect(findItem(changes, "View", ["Form and JSON"]).isChecked).toBe(true);
    expect(findItem(changes, "View", ["Form"]).isChecked).toBe(false);
    findItem(changes, "View", ["JSON"]).onSelect();

    expect(pickedViews).toEqual(["json"]);
});

test("marks the open panels, but not on the start screen", () => {
    const file = { canUndo: false, canRedo: false, canSave: false, view: "form" } as const;

    expect(findItem({ file, isSidePanelOpen: true }, "View", ["Side panel"]).isChecked).toBe(true);
    expect(findItem({ file, isSidePanelOpen: true }, "View", ["Problems"]).isChecked).toBe(false);
    expect(findItem({ isSidePanelOpen: true }, "View", ["Side panel"]).isChecked).toBe(false);
});

test("marks the theme in use, and changes to another one", () => {
    const pickedThemes: string[] = [];
    const changes: Partial<TitleBarMenuOptions> = { theme: "dark", onChangeTheme: (theme) => pickedThemes.push(theme) };

    expect(findItem(changes, "View", ["Theme", "Dark"]).isChecked).toBe(true);
    expect(findItem(changes, "View", ["Theme", "System"]).isChecked).toBe(false);
    findItem(changes, "View", ["Theme", "Light"]).onSelect();

    expect(pickedThemes).toEqual(["light"]);
});

test("says when there are no recent files", () => {
    expect(findItem({}, "File", ["Open recent", "No recent files"]).isDisabled).toBe(true);
});
