import { expect, test } from "vitest";
import type { MenuItem } from "../controls/MenuEntries.svelte";
import { readJson } from "../document/json";
import { buildIndentationMenu } from "./indentation-menu";

function buildItems(text: string): MenuItem[] {
    const groups = buildIndentationMenu({ file: readJson(text), onIndent: () => {}, onMinify: () => {} });
    return groups.flat().filter((entry): entry is MenuItem => !("groups" in entry));
}

function findChecked(text: string): string[] {
    const checked = buildItems(text).filter(({ isChecked }) => isChecked);
    return checked.map(({ label }) => label);
}

test("checks the indentation of the file", () => {
    expect(findChecked('{\n  "a": 1\n}')).toEqual(["2 spaces"]);
    expect(findChecked('{\n    "a": 1\n}')).toEqual(["4 spaces"]);
    expect(findChecked('{\n"a": 1\n}')).toEqual(["No indentation"]);
});

test("checks nothing for tabs, another number of spaces, and a file on one line", () => {
    expect(findChecked('{\n\t"a": 1\n}')).toEqual([]);
    expect(findChecked('{\n   "a": 1\n}')).toEqual([]);
    expect(findChecked('{"a":1}')).toEqual([]);
});

test("warns about comments only when the file has some", () => {
    expect(buildItems('{"a": 1} // b').at(-1)?.warning).toBe("Removes comments");
    expect(buildItems('{"a": 1}').at(-1)?.warning).toBeUndefined();
});
