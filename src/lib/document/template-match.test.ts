import { expect, test } from "vitest";
import { readJson } from "./json";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import type { Template } from "./template";
import { findMatchingTemplates, matchesTemplate } from "./template-match";

function buildTemplate(name: string, json: string, shape: Shape = EMPTY_SHAPE): Template {
    const { root } = readJson(json);
    if (root.kind !== "group" && root.kind !== "list") {
        throw new Error("The template must be a group or list.");
    }
    return { key: name, name, value: root, shape };
}

const dish = buildTemplate("Dish", '{ "name": "", "price": 0, "size": { "cm": 0 } }');

test.each([
    ["the same fields", '{ "name": "Pie", "price": 5, "size": { "cm": 7 } }', true],
    ["another order", '{ "size": { "cm": 7 }, "price": 5, "name": "Pie" }', true],
    ["a cleared number", '{ "name": "Pie", "price": null, "size": { "cm": 7 } }', true],
    ["a missing field", '{ "name": "Pie", "size": { "cm": 7 } }', false],
    ["an extra field", '{ "name": "Pie", "price": 5, "size": { "cm": 7 }, "note": "" }', false],
    ["an extra field further in", '{ "name": "Pie", "price": 5, "size": { "cm": 7, "unit": "" } }', false],
    ["a value of another kind", '{ "name": "Pie", "price": "5", "size": { "cm": 7 } }', false],
    ["a list", "[]", false],
    ["a null", "null", false],
])("compares a template with a value that has %s", (_name, json, isMatch) => {
    expect(matchesTemplate(readJson(json).root, dish, [dish])).toBe(isMatch);
});

test("compares the items of a list with its item type", () => {
    const tags = buildTemplate("Tags", "[]", { itemKind: "text" });
    const menu = buildTemplate("Menu", "[]", { itemTemplateKey: "Dish" });
    const templates = [dish, tags, menu];
    const findNames = (json: string): string[] => {
        return findMatchingTemplates(readJson(json).root, templates).map(({ name }) => name);
    };

    expect(findNames('["a", null]')).toEqual(["Tags"]);
    expect(findNames('[{ "name": "", "price": 1, "size": { "cm": 1 } }]')).toEqual(["Menu"]);
    expect(findNames('[{ "name": "" }]')).toEqual([]);
    expect(findNames("[]")).toEqual(["Tags", "Menu"]);
});

test("compares a group inside with the template that it follows", () => {
    const size = buildTemplate("Size", '{ "cm": 0, "unit": "" }');
    const shape = { fields: new Map([["size", { templateKey: "Size" }]]) };
    const meal = buildTemplate("Meal", '{ "size": { "cm": 0 } }', shape); // made before Size got a unit

    expect(matchesTemplate(readJson('{ "size": { "cm": 1, "unit": "x" } }').root, meal, [size, meal])).toBe(true);
    expect(matchesTemplate(readJson('{ "size": { "cm": 1 } }').root, meal, [size, meal])).toBe(false);
});
