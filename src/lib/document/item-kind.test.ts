import { expect, test } from "vitest";
import { fitsItemKind, resolveItemKind } from "./item-kind";
import { readJson } from "./json";
import type { Shape } from "./shape";

test.each<[string, Shape, string | undefined]>([
    ['["a", "b"]', {}, "text"],
    ["[1, null]", {}, "number"],
    ['["apple", { "name": "something" }]', {}, "mixed"],
    ["[]", {}, undefined],
    ["[null]", {}, undefined],
    ["[]", { itemKind: "mixed" }, "mixed"],
    ["[]", { itemKind: "number" }, "number"],
    ['["a", "b"]', { itemKind: "mixed" }, "mixed"],
])("takes the items of %s with the settings %o for %s", (text, shape, expected) => {
    const { root } = readJson(text);
    expect(root.kind === "list" && resolveItemKind(root, shape, [])).toBe(expected);
});

test("takes null in a list of any kind, and everything in a mixed list", () => {
    expect(fitsItemKind("null", "number")).toBe(true);
    expect(fitsItemKind("object", "mixed")).toBe(true);
    expect(fitsItemKind("object", undefined)).toBe(true);
    expect(fitsItemKind("text", "number")).toBe(false);
});
