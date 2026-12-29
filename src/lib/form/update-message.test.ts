import { expect, test } from "vitest";
import { buildCopiesQuestion, buildUpdateMessage } from "./update-message";

test("names a single new field, and counts several", () => {
    expect(buildUpdateMessage(["note"], "Dish", 11)).toBe("note was added to Dish. 11 copies don't have it yet.");
    expect(buildUpdateMessage(["note", "size > cm"], "Dish", 1)).toBe(
        "2 fields were added to Dish. 1 copy doesn't have them yet.",
    );
});

test("asks about one copy, and counts several", () => {
    expect(buildCopiesQuestion("Remove note", 1)).toBe("Remove note in 1 copy too?");
    expect(buildCopiesQuestion("Rename price to cost", 11)).toBe("Rename price to cost in 11 copies too?");
});
