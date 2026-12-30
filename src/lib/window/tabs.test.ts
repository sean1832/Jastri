import { expect, test } from "vitest";
import { readJson } from "../document/json";
import { buildNewFile, OpenFile } from "./open-file.svelte";
import { Tabs } from "./tabs.svelte";

function buildFile(path: string): OpenFile {
    const stamp = { modifiedMicroseconds: 1, sizeBytes: 2 };
    return new OpenFile(readJson("{}"), { path, encoding: "utf8", stamp });
}

function listNames(tabs: Tabs): string[] {
    return tabs.files.map(({ name }) => name);
}

test("starts with no files and the start screen", () => {
    const tabs = new Tabs();
    expect(tabs.files).toEqual([]);
    expect(tabs.shownFile).toBeNull();
});

test("adds a file right of the one on screen and shows it", () => {
    const tabs = new Tabs();
    const first = buildFile("D:\\a.json");
    tabs.add(first);
    tabs.add(buildFile("D:\\b.json"));
    tabs.show(first);
    tabs.add(buildFile("D:\\c.json"));

    expect(listNames(tabs)).toEqual(["a.json", "c.json", "b.json"]);
    expect(tabs.shownFile?.name).toBe("c.json");
});

test("adds a file at the end from the start screen, which keeps the tabs", () => {
    const tabs = new Tabs();
    tabs.add(buildFile("D:\\a.json"));
    tabs.add(buildFile("D:\\b.json"));
    tabs.show(null);
    expect(listNames(tabs)).toEqual(["a.json", "b.json"]);

    tabs.add(buildFile("D:\\c.json"));
    expect(listNames(tabs)).toEqual(["a.json", "b.json", "c.json"]);
});

test("shows the tab of a file that is already open, with its edits", () => {
    const tabs = new Tabs();
    const first = buildFile("D:\\cafe\\menu.json");
    tabs.add(first);
    tabs.add(buildFile("D:\\b.json"));

    tabs.add(buildFile("d:\\Cafe\\Menu.json"));

    expect(tabs.files).toHaveLength(2);
    expect(tabs.shownFile).toBe(first);
});

test("gives every new file its own tab", () => {
    const tabs = new Tabs();
    tabs.add(buildNewFile(listNames(tabs)));
    tabs.add(buildNewFile(listNames(tabs)));
    expect(listNames(tabs)).toEqual(["Untitled-1", "Untitled-2"]);
    expect(tabs.findFile("Untitled-1")).toBeUndefined();
});

test("shows the tab used before the closed one", () => {
    const tabs = new Tabs();
    const [first, second, third] = ["D:\\a.json", "D:\\b.json", "D:\\c.json"].map((path) => buildFile(path));
    tabs.add(first);
    tabs.add(second);
    tabs.add(third);
    tabs.show(first);

    tabs.remove(first);
    expect(tabs.shownFile).toBe(third);
    tabs.remove(third);
    expect(tabs.shownFile).toBe(second);
    tabs.remove(second);
    expect(tabs.shownFile).toBeNull();
    expect(tabs.files).toEqual([]);
});

test("stays on the same tab when another one closes", () => {
    const tabs = new Tabs();
    const first = buildFile("D:\\a.json");
    const second = buildFile("D:\\b.json");
    tabs.add(first);
    tabs.add(second);

    tabs.remove(first);
    expect(tabs.shownFile).toBe(second);
});

test("stays on the start screen when a tab closes", () => {
    const tabs = new Tabs();
    const first = buildFile("D:\\a.json");
    tabs.add(first);
    tabs.add(buildFile("D:\\b.json"));
    tabs.show(null);

    tabs.remove(first);
    expect(tabs.shownFile).toBeNull();
    expect(listNames(tabs)).toEqual(["b.json"]);
});

test("reads a closed file again when it opens again", () => {
    const tabs = new Tabs();
    const file = buildFile("D:\\a.json");
    tabs.add(file);
    tabs.remove(file);
    expect(tabs.findFile("D:\\a.json")).toBeUndefined();
});

function buildThreeTabs(): Tabs {
    const tabs = new Tabs();
    for (const path of ["D:\\a.json", "D:\\b.json", "D:\\c.json"]) {
        tabs.add(buildFile(path));
    }
    return tabs;
}

test("goes back and forth between the two tabs used last", () => {
    const tabs = buildThreeTabs();
    tabs.show(tabs.files[0]);
    tabs.move("olderTab");
    expect(tabs.shownFile?.name).toBe("c.json");
    tabs.show(tabs.shownFile); // Ctrl is released

    tabs.move("olderTab");
    expect(tabs.shownFile?.name).toBe("a.json");
});

test("reaches older tabs while the keys are held, and goes round", () => {
    const tabs = buildThreeTabs();
    const names: (string | undefined)[] = [];
    for (const move of ["olderTab", "olderTab", "olderTab", "newerTab"] as const) {
        tabs.move(move);
        names.push(tabs.shownFile?.name);
    }
    expect(names).toEqual(["b.json", "a.json", "c.json", "a.json"]);
});

test("goes left and right by place, and round at both ends", () => {
    const tabs = buildThreeTabs();
    const names: (string | undefined)[] = [];
    for (const move of ["rightTab", "leftTab", "leftTab"] as const) {
        tabs.move(move);
        names.push(tabs.shownFile?.name);
    }
    expect(names).toEqual(["a.json", "c.json", "b.json"]);
});

test("puts a tab in another place, and keeps the file on screen and the order of last use", () => {
    const tabs = buildThreeTabs();
    const [first, , last] = tabs.files;
    tabs.reorder(first, 1);
    expect(listNames(tabs)).toEqual(["b.json", "a.json", "c.json"]);
    tabs.reorder(first, 2);
    expect(listNames(tabs)).toEqual(["b.json", "c.json", "a.json"]);
    tabs.reorder(last, 0);
    expect(listNames(tabs)).toEqual(["c.json", "b.json", "a.json"]);

    expect(tabs.shownFile).toBe(last);
    tabs.move("olderTab");
    expect(tabs.shownFile?.name).toBe("b.json");
});

test("moves the tab on screen by one place, and stops at both ends", () => {
    const tabs = buildThreeTabs();
    tabs.reorderShown(1);
    expect(listNames(tabs)).toEqual(["a.json", "b.json", "c.json"]);
    tabs.reorderShown(-1);
    expect(listNames(tabs)).toEqual(["a.json", "c.json", "b.json"]);
    tabs.reorderShown(-1);
    tabs.reorderShown(-1);
    expect(listNames(tabs)).toEqual(["c.json", "a.json", "b.json"]);

    tabs.show(null);
    tabs.reorderShown(1);
    expect(listNames(tabs)).toEqual(["c.json", "a.json", "b.json"]);
});

test("leaves the start screen for the tab used last", () => {
    const tabs = buildThreeTabs();
    tabs.show(tabs.files[0]);
    tabs.show(null);
    tabs.move("olderTab");
    expect(tabs.shownFile?.name).toBe("a.json");

    const emptyTabs = new Tabs();
    emptyTabs.move("rightTab");
    expect(emptyTabs.shownFile).toBeNull();
});
