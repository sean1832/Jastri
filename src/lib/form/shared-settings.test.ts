import { expect, test } from "vitest";
import { findSharedSettings } from "./shared-settings";

test("gives all settings of a single value", () => {
    const shape = { description: "In dollars", minimum: "1" };

    expect(findSharedSettings([shape])).toEqual({ shape, mixedNames: new Set() });
});

test("gives the settings that are the same, and the names of those that differ", () => {
    const shared = findSharedSettings([
        { minimum: "1", maximum: "5", isInteger: true },
        { minimum: "1", maximum: "9" },
    ]);

    expect(shared).toEqual({ shape: { minimum: "1" }, mixedNames: new Set(["maximum", "isInteger"]) });
});

test("compares options by their texts", () => {
    const options = ["light", "dark"];

    expect(findSharedSettings([{ options }, { options: [...options] }]).shape).toEqual({ options });
    expect(findSharedSettings([{ options }, { options: ["dark", "light"] }]).mixedNames).toEqual(new Set(["options"]));
});

test("leaves out the settings of the fields and items inside", () => {
    const shape = { items: { minimum: "1" }, fields: new Map([["price", { minimum: "1" }]]) };

    expect(findSharedSettings([shape, {}])).toEqual({ shape: {}, mixedNames: new Set() });
});
