import { expect, test } from "vitest";
import { findIndentation, readIndentation } from "./indentation";

test("reads the spaces of the first indented line", () => {
    expect(readIndentation('{\n    "title": "Menu"\n}')).toBe("    ");
});

test("reads a tab from a file with Windows line endings", () => {
    expect(readIndentation('{\r\n\t"title": "Menu"\r\n}')).toBe("\t");
});

test("skips a line that holds only spaces", () => {
    expect(readIndentation('{\n \n  "title": "Menu"\n}')).toBe("  ");
});

test("uses two spaces when no line is indented", () => {
    expect(readIndentation('{"title":"Menu"}')).toBe("  ");
});

test("skips a line inside a comment", () => {
    expect(readIndentation('/*\n * Settings\n */\n{\n    "title": "Menu"\n}')).toBe("    ");
});

test("finds the indentation of the last line, before any comment on it", () => {
    expect(findIndentation(" // side\n\n    /* key */ ")).toBe("    ");
});

test("finds no indentation without a line break", () => {
    expect(findIndentation("  ")).toBeUndefined();
});

test("reads no indentation when the fields start at the left edge", () => {
    expect(readIndentation('{\n"title": "Menu",\n"sizes": [\n1\n]\n}')).toBe("");
    expect(readIndentation('// menu\n{"title": "Menu"}\n')).toBe("  ");
});
