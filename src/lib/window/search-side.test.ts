import { expect, test } from "vitest";
import { findSearchSide } from "./search-side";

test("searches the side on screen, or the last one when both are", () => {
    expect(findSearchSide("form", "json")).toBe("form");
    expect(findSearchSide("json", "form")).toBe("json");
    expect(findSearchSide("both", "form")).toBe("form");
    expect(findSearchSide("both", "json")).toBe("json");
});
