import { expect, test } from "vitest";
import { findSearchSpace } from "./search-space";

test("grows with each line of the search bar", () => {
    expect(findSearchSpace(false, false)).toBeLessThan(findSearchSpace(true, false));
    expect(findSearchSpace(true, false)).toBeLessThan(findSearchSpace(true, true));
    expect(findSearchSpace(false, true)).toBe(findSearchSpace(false, false)); // the closed row says nothing
});
