import { expect, test } from "vitest";
import { readClip } from "../document/clip";
import { EMPTY_SCHEMA } from "../document/schema";
import { buildRefusal, fitClips } from "./item-fit";
import type { ItemType } from "./item-type";

test.each<[string, ItemType, object]>([
    ["5", "text", { kind: "text", text: "5" }],
    ['"2.50"', "number", { kind: "number", text: "2.50" }],
])("converts %s for a list of %s", (text, itemType, expected) => {
    const fitted = fitClips([readClip(text)], itemType);
    expect(fitted?.clips).toMatchObject([{ value: expected }]);
    expect(fitted?.isConverted).toBe(true);
});

test("gives a converted value no settings of its old type", () => {
    const clip = { ...readClip("5"), schema: { ...EMPTY_SCHEMA, rootShape: { minimum: "0" } } };
    expect(fitClips([clip], "text")?.clips[0].schema.rootShape).toEqual({});
});

test("leaves what fits as it is, and takes all or nothing", () => {
    const five = readClip("5");
    const nothing = readClip("null");
    expect(fitClips([five, nothing], "number")).toEqual({ clips: [five, nothing], isConverted: false });
    expect(fitClips([five, readClip('{ "a": 1 }')], "number")).toBeNull();
});

test("names the list and the value that it does not take", () => {
    const values = [readClip("5").value, readClip('{ "a": 1 }').value];
    expect(buildRefusal(values, "number")).toBe("List of Number cannot take an object.");
});
