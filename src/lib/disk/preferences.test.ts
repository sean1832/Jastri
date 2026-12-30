import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { FIRST_PREFERENCES, readPreferences, writePreferences } from "./preferences";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

/** Stand-in for the settings folder. It holds the text of the preferences, or no file. */
function mockSettingsFolder(storedText?: string): void {
    const stamp = { modifiedMicroseconds: 0, sizeBytes: 0 };
    let text = storedText;
    mockIPC((command, values) => {
        switch (command) {
            case "plugin:path|resolve_directory":
                return "settings";
            case "plugin:path|join":
                return (values as { paths: string[] }).paths.join("/"); // sent by join
            case "read_text_file":
                expect(values).toMatchObject({ path: "settings/preferences.json" });
                return text === undefined ? Promise.reject({ kind: "notFound" }) : { text, encoding: "utf8", stamp };
            case "write_text_file":
                expect(values).toMatchObject({ path: "settings/preferences.json" });
                text = (values as { text: string }).text; // sent by writeTextFile
                return stamp;
            default:
                throw new Error(`Command must be mocked: ${command}`);
        }
    });
}

test("starts with the theme of the system", async () => {
    mockSettingsFolder();
    expect(await readPreferences()).toEqual({ theme: "system" });
});

test("reads back the preferences it stored", async () => {
    mockSettingsFolder();
    await writePreferences({ theme: "dark" });
    expect(await readPreferences()).toEqual({ theme: "dark" });
});

test.each(["not JSON", "[]", "{}", '{ "theme": "blue" }', '{ "theme": 1 }'])(
    "starts afresh when the stored preferences are damaged: %s",
    async (text) => {
        mockSettingsFolder(text);
        expect(await readPreferences()).toEqual(FIRST_PREFERENCES);
    },
);
