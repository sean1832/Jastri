import { expect, test } from "vitest";
import type { Shape } from "../document/shape";
import { findSliderRange } from "./slider-range";

test.each<[string, Shape, string]>([
    ["1 for a wide range", { minimum: "1", maximum: "50" }, "1"],
    ["0.01 for a range of 1", { minimum: "0", maximum: "1" }, "0.01"],
    ["0.01 for a min with decimals", { minimum: "0.5", maximum: "2" }, "0.01"],
    ["0.01 for a max with decimals", { minimum: "0", maximum: "2.5" }, "0.01"],
    ["1 for limits written with a zero decimal", { minimum: "0.0", maximum: "5.0" }, "1"],
    ["the one that is set", { minimum: "0", maximum: "1", step: "0.25" }, "0.25"],
    ["1 when the one that is set is 0", { minimum: "0", maximum: "50", step: "0" }, "1"],
    ["1 for integers in a range of 1", { minimum: "0", maximum: "1", isInteger: true }, "1"],
    ["1 when the one that is set is no integer", { minimum: "0", maximum: "9", isInteger: true, step: "0.5" }, "1"],
    ["1 when the one that is set is below 0", { minimum: "0", maximum: "50", step: "-5" }, "1"],
])("takes a step of %s", (_name, shape, step) => {
    expect(findSliderRange(shape)).toEqual({ minimum: shape.minimum, maximum: shape.maximum, step });
});

test("starts and ends at integers when only those fit", () => {
    const range = findSliderRange({ minimum: "0.5", maximum: "9.5", isInteger: true });
    expect(range).toEqual({ minimum: "1", maximum: "9", step: "1" });
});

test.each<[string, Shape]>([
    ["without a max", { minimum: "1" }],
    ["without a min", { maximum: "50" }],
    ["with equal limits", { minimum: "5", maximum: "5.0" }],
    ["with a single integer in it", { minimum: "0.5", maximum: "1.5", isInteger: true }],
    ["with a max below the min", { minimum: "9", maximum: "3" }],
])("has no range %s", (_name, shape) => {
    expect(findSliderRange(shape)).toBeNull();
});
