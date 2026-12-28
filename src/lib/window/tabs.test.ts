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
    tabs.add(buildNewFile());
    tabs.add(buildNewFile());
    expect(listNames(tabs)).toEqual(["Untitled", "Untitled"]);
    expect(tabs.findFile("Untitled")).toBeUndefined();
});
