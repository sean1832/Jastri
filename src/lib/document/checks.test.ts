import { expect, test } from "vitest";
import { checkLimits } from "./checks";
import { readJson } from "./json";
import type { Shape } from "./shape";

const RANGE: Shape = { minimum: "1", maximum: "50" };

test.each<[string, Shape, string, string]>([
    ["0", RANGE, "price must be from 1 to 50.", "1"],
    ["50.01", RANGE, "price must be from 1 to 50.", "50"],
    ["-0.5", { minimum: "0" }, "price must be 0 or more.", "0"],
    ["2e3", { maximum: "9.50" }, "price must be 9.50 or less.", "9.50"],
])("finds that %s is outside its limits", (text, shape, message, nearestNumber) => {
    expect(checkLimits(readJson(text).root, shape, "price")).toEqual({ message, nearestNumber });
});

test.each<[string, Shape | undefined]>([
    ["1", RANGE],
    ["5e1", RANGE],
    ["99", {}],
    ["99", undefined],
    ["null", RANGE],
    ['"99"', RANGE],
    ["99", { minimum: "9", maximum: "3" }],
])("finds nothing wrong with %s", (text, shape) => {
    expect(checkLimits(readJson(text).root, shape, "price")).toBeNull();
});
