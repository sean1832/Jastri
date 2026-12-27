import { expect, test } from "vitest";
import { FileError } from "../disk/text-file";
import { readJson } from "../document/json";
import { buildOpenErrorMessage } from "./open-error";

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
