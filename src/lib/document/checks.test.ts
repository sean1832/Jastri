import { expect, test } from "vitest";
import { checkChoice, checkItemKind, checkNumber, checkRequired } from "./checks";
import { readJson } from "./json";
import type { Shape } from "./shape";
import type { Template } from "./template";

const RANGE: Shape = { minimum: "1", maximum: "50" };

test.each<[string, Shape, string, string | undefined]>([
    ["0", RANGE, "price must be from 1 to 50.", "1"],
    ["50.01", RANGE, "price must be from 1 to 50.", "50"],
    ["-0.5", { minimum: "0" }, "price must be 0 or more.", "0"],
    ["2e3", { maximum: "9.50" }, "price must be 9.50 or less.", "9.50"],
    ["5.5", { isInteger: true }, "price must be an integer.", "6"],
    ["-0.4", { isInteger: true }, "price must be an integer.", "0"],
    ["9.5", { isInteger: true, maximum: "9.5" }, "price must be an integer.", "9"],
    ["12", { isInteger: true, maximum: "9.5" }, "price must be 9.5 or less.", "9"],
    ["0.5", { isInteger: true, minimum: "0.2", maximum: "0.8" }, "price must be an integer.", undefined],
])("finds that %s does not fit %o", (text, shape, message, nearestNumber) => {
    expect(checkNumber(readJson(text).root, shape, "price")).toEqual({ message, nearestNumber });
});

test.each<[string, Shape]>([
    ["1", RANGE],
    ["5e1", RANGE],
    ["99", {}],
    ["null", { ...RANGE, isInteger: true }],
    ['"99"', RANGE],
    ["99", { minimum: "9", maximum: "3" }],
    ["5.0", { isInteger: true }],
    ["1e400", { isInteger: true }],
])("finds nothing wrong with %s for %o", (text, shape) => {
    expect(checkNumber(readJson(text).root, shape, "price")).toBeNull();
});

test("finds an item that is not what its list holds", () => {
    const text = readJson('"a"').root;
    expect(checkItemKind(text, { itemKind: "number" }, [], "Item 2")).toEqual({ message: "Item 2 must be a number." });
    expect(checkItemKind(text, { itemKind: "mixed" }, [], "Item 2")).toBeNull();
    expect(checkItemKind(text, {}, [], "Item 2")).toBeNull();
    const dish: Template = { key: "Dish", name: "Dish", value: { kind: "group", id: 0, fields: [] }, shape: {} };
    const dishes: Shape = { itemTemplateKey: "Dish" };
    expect(checkItemKind(text, dishes, [dish], "Item 2")).toEqual({ message: "Item 2 must be a group." });
    expect(checkItemKind(readJson("{}").root, dishes, [dish], "Item 2")).toBeNull();
    expect(checkItemKind(text, dishes, [], "Item 2")).toBeNull();
    expect(checkItemKind(readJson("null").root, { itemKind: "number" }, [], "Item 2")).toBeNull();
});

test("finds a choice that is none of its options", () => {
    const theme: Shape = { textType: "choice", options: ["light", "dark"] };
    const { root } = readJson('"Dark"');
    expect(checkChoice(root, theme, "theme")).toEqual({ message: "theme must be one of its options." });
    expect(checkChoice(root, { ...theme, textType: undefined }, "theme")).toBeNull();
    expect(checkChoice(root, { textType: "choice" }, "theme")).toBeNull();
});

test.each(['"dark"', '""', "null", "5"])("finds nothing wrong with %s for a choice", (text) => {
    const theme: Shape = { textType: "choice", options: ["light", "dark"] };
    expect(checkChoice(readJson(text).root, theme, "theme")).toBeNull();
});

test.each(['""', "null", undefined])("finds that a required field is blank with %s", (text) => {
    const value = text === undefined ? undefined : readJson(text).root;
    expect(checkRequired(value, { isRequired: true }, "price")).toEqual({ message: "price must be filled in." });
    expect(checkRequired(value, {}, "price")).toBeNull();
});

test.each(["0", "false", '" "', "{}", "[]"])("finds that a required field is filled in with %s", (text) => {
    expect(checkRequired(readJson(text).root, { isRequired: true }, "price")).toBeNull();
});
