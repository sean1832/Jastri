import { expect, test } from "vitest";
import { findScrollSpeed } from "./edge-scroll";

test("scrolls only near an edge, and faster closer to it", () => {
    expect(findScrollSpeed(300, 100, 700)).toBe(0);
    expect(findScrollSpeed(124, 100, 700)).toBe(-600);
    expect(findScrollSpeed(676, 100, 700)).toBe(600);
});

test("keeps the highest speed for a pointer outside the area", () => {
    expect(findScrollSpeed(20, 100, 700)).toBe(-1200);
    expect(findScrollSpeed(900, 100, 700)).toBe(1200);
});
