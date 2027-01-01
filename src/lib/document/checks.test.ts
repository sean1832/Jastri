import { expect, test } from "vitest";
import {
    checkChoice,
    checkColor,
    checkDateTime,
    checkIdentifier,
    checkItemKind,
    checkNumber,
    checkRequired,
    checkUrl,
    checkValue,
} from "./checks";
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
    const dish: Template = { key: "Dish", name: "Dish", value: { kind: "object", id: 0, fields: [] }, shape: {} };
    const dishes: Shape = { itemTemplateKey: "Dish" };
    expect(checkItemKind(text, dishes, [dish], "Item 2")).toEqual({ message: "Item 2 must be an object." });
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

test("finds a text that is no date and no time", () => {
    const when: Shape = { textType: "dateTime" };
    const message = "when must be a date or time, such as 2026-12-28 or 14:30:00.";
    expect(checkDateTime(readJson('"2026-02-30"').root, when, "when")).toEqual({ message });
    expect(checkDateTime(readJson('"2026-02-30"').root, {}, "when")).toBeNull();
});

test.each(['"2026-12-28"', '"14:30:00"', '"2026-12-28T14:30:00Z"', '""', "null"])(
    "takes %s as a date or time",
    (text) => {
        expect(checkDateTime(readJson(text).root, { textType: "dateTime" }, "when")).toBeNull();
    },
);

test("finds a text that is no color", () => {
    const message = "tint must be a hex or RGB colour, such as #3994bc or rgb(57, 148, 188).";
    expect(checkColor(readJson('"red"').root, { textType: "color" }, "tint")).toEqual({ message });
    expect(checkColor(readJson('"red"').root, {}, "tint")).toBeNull();
});

test.each(['"#39c"', '"rgb(57 148 188)"', '""', "null"])("takes %s as a color", (text) => {
    expect(checkColor(readJson(text).root, { textType: "color" }, "tint")).toBeNull();
});

test("finds a text that is no web address", () => {
    const website: Shape = { textType: "url" };
    const message = "website must be a web address, such as https://example.com.";
    expect(checkUrl(readJson('"example.com"').root, website, "website")).toEqual({ message });
    expect(checkValue(readJson('"example.com"').root, website, "website")).toEqual({ message });
    expect(checkUrl(readJson('"example.com"').root, {}, "website")).toBeNull();
});

test.each(['"https://example.com"', '""', "null", "1"])("takes %s as a web address", (text) => {
    expect(checkUrl(readJson(text).root, { textType: "url" }, "website")).toBeNull();
});

test("takes only a UUID as an ID", () => {
    const sku: Shape = { textType: "identifier" };
    const message = "sku must be a UUID, such as 0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70.";
    expect(checkIdentifier(readJson('"user-1"').root, sku, "sku")).toEqual({ message });
    expect(checkValue(readJson('"user-1"').root, sku, "sku")).toEqual({ message });
    expect(checkIdentifier(readJson('"user-1"').root, {}, "sku")).toBeNull();
});

test.each(['"01890A5D-AC96-774B-BCCE-B302099A8057"', '""', "null", "1"])("takes %s as an ID", (text) => {
    expect(checkIdentifier(readJson(text).root, { textType: "identifier" }, "sku")).toBeNull();
});

test("takes only an ID in the style of its place", () => {
    const compact: Shape = { textType: "identifier", isCompact: true };
    const uuid = readJson('"0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70"').root;
    const message = "sku must be a UUID without hyphens, such as 0b9d3c5e7a414f269c8d2e6f1a3b5c70.";
    expect(checkIdentifier(uuid, compact, "sku")).toEqual({ message });
    const ulid: Shape = { textType: "identifier", identifierFormat: "ulid" };
    expect(checkIdentifier(uuid, ulid, "sku")?.message).toMatch("must be a ULID");
    expect(checkIdentifier(readJson('"01ARZ3NDEKTSV4RRFFQ69G5FAV"').root, ulid, "sku")).toBeNull();
});

test("gives one problem for a value, the blank first", () => {
    const tint: Shape = { textType: "color", isRequired: true };
    expect(checkValue(readJson('""').root, tint, "tint")?.message).toBe("tint must be filled in.");
    expect(checkValue(readJson('"red"').root, tint, "tint")?.message).toMatch("must be a hex");
    expect(checkValue(readJson('"#fff"').root, tint, "tint")).toBeNull();
});
