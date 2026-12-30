import { expect, test } from "vitest";
import { readJson, writeJson } from "./json";
import { copyBlank, findItemTemplate, resolveItemShape } from "./template";
import type { Template } from "./template";
import type { JsonValue } from "./value";

const DISH: Template = {
    key: "Dish",
    name: "Main dish",
    value: { kind: "object", id: 0, fields: [] },
    shape: {},
};

test("empties every value of a copy and keeps its fields, types, and order", () => {
    const text = '{"name": "Pie", "price": 9.50, "isNew": true, "gone": null, "tags": ["a"], "size": {"cm": 20}}';
    const blank = '{"name": "", "price": 0, "isNew": false, "gone": null, "tags": [], "size": {"cm": 0}}';
    expect(write(copyBlank(readJson(text).root))).toBe(blank);
});

test("gives a blank copy its own ids", () => {
    const { root } = readJson('{"name": "Pie"}');
    expect(copyBlank(root).id).not.toBe(root.id);
});

test("finds the template that a list follows by its key, not by its name", () => {
    expect(findItemTemplate([DISH], { itemTemplateKey: "Dish" })).toBe(DISH);
    expect(findItemTemplate([DISH], { itemTemplateKey: "Main dish" })).toBeUndefined();
    expect(findItemTemplate([DISH], {})).toBeUndefined();
});

test("takes the shape of the items from the template, or from a list without one", () => {
    const dish = { ...DISH, shape: { textType: "color" } } as const;
    expect(resolveItemShape([dish], { itemTemplateKey: "Dish" })).toBe(dish.shape);
    expect(resolveItemShape([dish], { items: { minimum: "1" } })).toEqual({ minimum: "1" });
    expect(resolveItemShape([], { itemTemplateKey: "Dish" })).toEqual({});
});

function write(root: JsonValue): string {
    return writeJson({ before: "", root, after: "", indentation: "  ", lineEnding: "\n" });
}
