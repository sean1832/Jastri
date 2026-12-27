import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { FileError, readTextFile, writeTextFile } from "./text-file";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const stamp = { modifiedMicroseconds: 5, sizeBytes: 3 };

test("sends a save with the names Rust expects", async () => {
    const calls: unknown[] = [];
    mockIPC((command, values) => {
        calls.push([command, values]);
        return stamp;
    });

    const newStamp = await writeTextFile("menu.json", "[1]", "utf8", null);

    expect(newStamp).toEqual(stamp);
    expect(calls).toEqual([
        ["write_text_file", { path: "menu.json", text: "[1]", encoding: "utf8", expectedStamp: null }],
    ]);
});

test("gives the reason a file was refused", async () => {
    mockIPC(() => Promise.reject({ kind: "notFound" })); // plain object, as Rust sends it
    const refusal = await readTextFile("menu.json").catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(FileError);
    expect(refusal).toMatchObject({ kind: "notFound" });
});

test("keeps the words of the operating system", async () => {
    mockIPC(() => Promise.reject({ kind: "other", message: "The disk is full." }));
    await expect(readTextFile("menu.json")).rejects.toThrow("The disk is full.");
});

test("reports a call that Tauri refused as a plain error", async () => {
    mockIPC(() => Promise.reject("command read_text_file not found"));
    const refusal = await readTextFile("menu.json").catch((error: unknown) => error);
    expect(refusal).not.toBeInstanceOf(FileError);
    expect(refusal).toEqual(new Error("command read_text_file not found"));
});
