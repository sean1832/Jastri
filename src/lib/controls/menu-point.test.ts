import { expect, test } from "vitest";
import { findMenuStart } from "./menu-point";

test("a menu starts at the pointer where it fits", () => {
    expect(findMenuStart(100, 200, 800)).toBe(100);
    expect(findMenuStart(592, 200, 800)).toBe(592);
});

test("a menu ends at the pointer near the end of the window", () => {
    expect(findMenuStart(593, 200, 800)).toBe(393);
});

test("a menu that fits on neither side starts at the edge of the window", () => {
    expect(findMenuStart(150, 200, 300)).toBe(8);
});
