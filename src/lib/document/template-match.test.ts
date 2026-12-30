import { expect, test } from "vitest";
import { readJson } from "./json";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import type { Template } from "./template";
import { findMatchingTemplates, findMissingNames } from "./template-match";

function buildTemplate(name: string, json: string, shape: Shape = EMPTY_SHAPE): Template {
    const { root } = readJson(json);
    if (root.kind !== "object" && root.kind !== "list") {
        throw new Error("The template must be an object or list.");
    }
    return { key: name, name, value: root, shape };
}

const dish = buildTemplate("Dish", '{ "name": "", "price": 0, "size": { "cm": 0 } }');

test.each([
    ["the same fields", '{ "name": "Pie", "price": 5, "size": { "cm": 7 } }', []],
    ["another order", '{ "size": { "cm": 7 }, "price": 5, "name": "Pie" }', []],
    ["a cleared number", '{ "name": "Pie", "price": null, "size": { "cm": 7 } }', []],
    ["a missing field", '{ "name": "Pie", "size": { "cm": 7 } }', ["price"]],
    ["missing fields further in", '{ "name": "Pie", "size": {} }', ["size > cm", "price"]],
    ["none of the fields", "{}", null],
    ["an extra field", '{ "name": "Pie", "price": 5, "size": { "cm": 7 }, "note": "" }', null],
    ["an extra field further in", '{ "name": "Pie", "price": 5, "size": { "cm": 7, "unit": "" } }', null],
    ["a value of another kind", '{ "name": "Pie", "price": "5", "size": { "cm": 7 } }', null],
    ["a list", "[]", null],
    ["a null", "null", null],
])("compares a template with a value that has %s", (_name, json, missingNames) => {
    expect(findMissingNames(readJson(json).root, dish, [dish])).toEqual(missingNames);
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
    expect(findNames('[{ "note": "" }]')).toEqual([]);
    expect(findNames("[]")).toEqual(["Tags", "Menu"]);
});

test("compares an object inside with the template that it follows", () => {
    const size = buildTemplate("Size", '{ "cm": 0, "unit": "" }');
    const shape = { fields: new Map([["size", { templateKey: "Size" }]]) };
    const meal = buildTemplate("Meal", '{ "size": { "cm": 0 } }', shape); // made before Size got a unit

    expect(findMissingNames(readJson('{ "size": { "cm": 1, "unit": "x" } }').root, meal, [size, meal])).toEqual([]);
    expect(findMissingNames(readJson('{ "size": { "cm": 1 } }').root, meal, [size, meal])).toEqual(["size > unit"]);
});

test("puts the templates without a missing field first", () => {
    const meal = buildTemplate("Meal", '{ "name": "", "price": 0 }');
    const { root } = readJson('{ "name": "Pie" }');
    const name = buildTemplate("Name", '{ "name": "" }');
    expect(findMatchingTemplates(root, [meal, name]).map((template) => template.name)).toEqual(["Name", "Meal"]);
});
