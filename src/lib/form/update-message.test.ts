import { expect, test } from "vitest";
import { buildUpdateMessage } from "./update-message";

test("names a single new field, and counts several", () => {
    expect(buildUpdateMessage(["note"], "Dish", 11)).toBe("note was added to Dish. 11 others don't have it yet.");
    expect(buildUpdateMessage(["note", "size > cm"], "Dish", 1)).toBe(
        "2 fields were added to Dish. 1 other doesn't have them yet.",
    );
});
