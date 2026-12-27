import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { addRecentFile, readRecentFiles, writeRecentFiles } from "./recent-files";
import type { RecentFile } from "./recent-files";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const monday = new Date("2026-01-05T09:00:00Z");
const tuesday = new Date("2026-01-06T09:00:00Z");

/** Stand-in for the settings folder. It holds the text of the list, or no file. */
function mockSettingsFolder(storedText?: string): void {
    const stamp = { modifiedMicroseconds: 0, sizeBytes: 0 };
    let text = storedText;
    mockIPC((command, values) => {
        switch (command) {
            case "plugin:path|resolve_directory":
                return "settings";
            case "plugin:path|join":
                return "settings/recent-files.json";
            case "read_text_file":
                if (text === undefined) {
                    return Promise.reject({ kind: "notFound" });
                }
                return { text, encoding: "utf8", stamp };
            case "write_text_file":
                text = (values as { text: string }).text; // sent by writeTextFile
                return stamp;
            default:
                throw new Error(`Command must be mocked: ${command}`);
        }
    });
}

test("puts the newest file first", () => {
    const recentFiles = addRecentFile(addRecentFile([], "a.json", monday), "b.json", tuesday);
    expect(recentFiles.map((file) => file.path)).toEqual(["b.json", "a.json"]);
});

test("moves a file opened again to the front", () => {
    const first = addRecentFile(addRecentFile([], "a.json", monday), "b.json", monday);
    expect(addRecentFile(first, "a.json", tuesday)).toEqual([
        { path: "a.json", openedAt: "2026-01-06T09:00:00.000Z" },
        { path: "b.json", openedAt: "2026-01-05T09:00:00.000Z" },
    ]);
});

test("forgets the oldest file after 10", () => {
    let recentFiles: readonly RecentFile[] = [];
    for (let i = 0; i < 11; i++) {
        recentFiles = addRecentFile(recentFiles, `${i}.json`, monday);
    }
    expect(recentFiles).toHaveLength(10);
    expect(recentFiles.at(-1)?.path).toBe("1.json");
});

test("reads back the list it stored", async () => {
    mockSettingsFolder();
    const recentFiles = addRecentFile([], "a.json", monday);
    await writeRecentFiles(recentFiles);
    expect(await readRecentFiles()).toEqual(recentFiles);
});

test("starts with an empty list when none is stored", async () => {
    mockSettingsFolder();
    expect(await readRecentFiles()).toEqual([]);
});

test("ignores a damaged list", async () => {
    mockSettingsFolder("[{");
    expect(await readRecentFiles()).toEqual([]);

    mockSettingsFolder('{ "path": "a.json" }');
    expect(await readRecentFiles()).toEqual([]);
});

test("skips a damaged entry and keeps the rest", async () => {
    const entry = { path: "a.json", openedAt: "2026-01-05T09:00:00.000Z" };
    mockSettingsFolder(JSON.stringify([{ path: 5 }, null, entry]));
    expect(await readRecentFiles()).toEqual([entry]);
});
