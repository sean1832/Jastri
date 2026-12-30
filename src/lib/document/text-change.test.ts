import { expect, test } from "vitest";
import { findTextChange } from "./text-change";

test("covers only the part that differs", () => {
    expect(findTextChange('{ "a": 1, "b": 2 }', '{ "a": 15, "b": 2 }')).toEqual({ from: 8, to: 8, insert: "5" });
    expect(findTextChange("[1, 20, 3]", "[1, 4, 3]")).toEqual({ from: 4, to: 6, insert: "4" });
});

test("never counts a character twice when the texts repeat", () => {
    expect(findTextChange("[0, 0]", "[0, 0, 0]")).toEqual({ from: 5, to: 5, insert: ", 0" });
    expect(findTextChange("[0, 0, 0]", "[0, 0]")).toEqual({ from: 5, to: 8, insert: "" });
});

test("finds nothing to change in the same text", () => {
    expect(findTextChange("{}\n", "{}\n")).toBeNull();
});

test("fills and empties a text", () => {
    expect(findTextChange("", "{}")).toEqual({ from: 0, to: 0, insert: "{}" });
    expect(findTextChange("{}", "")).toEqual({ from: 0, to: 2, insert: "" });
});
