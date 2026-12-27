import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { JsonError, writeJson } from "../document/json";
import { buildNewFile, readOpenFile } from "./open-file.svelte";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const stamp = { modifiedMicroseconds: 5, sizeBytes: 9 };

test("opens a file with its exact text and its place on disk", async () => {
    mockIPC(() => ({ text: "[1.0, 2]\r\n", encoding: "utf8WithMark", stamp }));

    const file = await readOpenFile("D:\\cafe\\menu.json");

    expect(file.name).toBe("menu.json");
    expect(writeJson(file.json)).toBe("[1.0, 2]\r\n");
    expect(file.place).toEqual({ path: "D:\\cafe\\menu.json", encoding: "utf8WithMark", stamp });
});

test("refuses a file that is not JSON", async () => {
    mockIPC(() => ({ text: "hello", encoding: "utf8", stamp }));
    await expect(readOpenFile("notes.txt")).rejects.toThrow(JsonError);
});

test("starts a new file with an empty group and no place on disk", () => {
    const file = buildNewFile();
    expect(file.name).toBe("Untitled");
    expect(file.place).toBeNull();
    expect(writeJson(file.json)).toBe("{}\n");
});
