import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import capability from "../../../src-tauri/capabilities/default.json";
import { readPreview, showFile } from "./file-preview";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

test("reads an image with its media type", async () => {
    mockIPC((command, values) => {
        expect(command).toBe("read_preview");
        expect(values).toEqual({ path: "D:\\cup.png", folder: "D:\\site", isImage: true });
        return new Uint8Array([1, 2, 3]).buffer;
    });
    const preview = await readPreview("D:\\cup.png", "D:\\site", "image/png");
    if (preview.kind !== "image") {
        throw new Error("Preview must be an image.");
    }
    expect([preview.image.type, preview.image.size]).toEqual(["image/png", 3]);
});

test("only looks for a file that is no image", async () => {
    mockIPC((_command, values) => {
        expect(values).toMatchObject({ isImage: false });
        return new ArrayBuffer(0);
    });
    expect(await readPreview("D:\\menu.pdf", null, null)).toEqual({ kind: "file" });
});

test.each([
    [{ kind: "notFound" }, "notFound"],
    [{ kind: "otherComputer" }, "otherComputer"],
    [{ kind: "newerKind" }, "other"],
    ["Command read_preview not found", "other"],
])("gives the reason for %j", async (reason, problem) => {
    mockIPC(() => Promise.reject(reason));
    expect(await readPreview("D:\\cup.png", null, "image/png")).toEqual({ kind: "problem", problem });
});

test("shows a file without opening it", async () => {
    const commands: unknown[] = [];
    mockIPC((command, values) => {
        commands.push([command, values]);
    });
    await showFile("D:\\cup.png");
    expect(commands).toEqual([["plugin:opener|reveal_item_in_dir", { paths: ["D:\\cup.png"] }]]);
    expect(capability.permissions).not.toContain("opener:allow-open-path"); // could start a program
});
