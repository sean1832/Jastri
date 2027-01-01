import { expect, test } from "vitest";
import { buildCopiesQuestion, buildSetMessage, buildUpdateMessage } from "./update-message";

test("names a single new field, and counts several", () => {
    expect(buildUpdateMessage(["note"], "Dish", 11)).toBe("note was added to Dish. 11 copies don't have it yet.");
    expect(buildUpdateMessage(["note", "size > cm"], "Dish", 1)).toBe(
        "2 fields were added to Dish. 1 copy doesn't have them yet.",
    );
});

test("tells how many copies were set, and how many of them lost a value", () => {
    expect(buildSetMessage(6, 0)).toBe("Updated 6 copies.");
    expect(buildSetMessage(6, 4)).toBe("Updated 6 copies, replaced 4 values.");
    expect(buildSetMessage(1, 1)).toBe("Updated 1 copy, replaced 1 value.");
});

test("asks about one copy, and counts several", () => {
    expect(buildCopiesQuestion("Remove note", 1)).toBe("Remove note in 1 copy too?");
    expect(buildCopiesQuestion("Rename price to cost", 11)).toBe("Rename price to cost in 11 copies too?");
});
