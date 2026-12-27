import { expect, test } from "vitest";
import { FileError } from "../disk/text-file";
import { readJson } from "../document/json";
import { buildOpenErrorMessage, buildSaveErrorMessage } from "./file-errors";

test("names the line of a JSON mistake", () => {
    let error: unknown;
    try {
        readJson('{\n  "price" 5\n}');
    } catch (thrown) {
        error = thrown;
    }
    expect(buildOpenErrorMessage("/cafe/menu.json", error)).toBe(
        "menu.json must be valid JSON. Line 2 must have a colon after the key.",
    );
});

test("explains a file that is gone", () => {
    expect(buildOpenErrorMessage("/cafe/menu.json", new FileError("notFound"))).toBe(
        "menu.json must exist. It was moved, renamed, or deleted.",
    );
});

test("passes on the words of the system for any other reason", () => {
    expect(buildOpenErrorMessage("/cafe/menu.json", new FileError("other", "The disk is full."))).toBe(
        "menu.json was not opened. The disk is full.",
    );
});

test("offers Save As when the file must not be changed", () => {
    const message = buildSaveErrorMessage("D:\\cafe\\menu.json", new FileError("permissionDenied"));
    expect(message).toContain("menu.json must be a file that you are allowed to change.");
    expect(message).toContain("Save As");
});

test("gives the words of the system for any other failed save", () => {
    const message = buildSaveErrorMessage("menu.json", new FileError("other", "The disk is full."));
    expect(message).toBe("menu.json was not saved. The disk is full.");
});
