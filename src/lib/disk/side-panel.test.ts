import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { FIRST_SIDE_PANEL_VIEW, readSidePanelView, writeSidePanelView } from "./side-panel";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

/** Stand-in for the settings folder. It holds the text of the view, or no file. */
function mockSettingsFolder(storedText?: string): void {
    const stamp = { modifiedMicroseconds: 0, sizeBytes: 0 };
    let text = storedText;
    mockIPC((command, values) => {
        switch (command) {
            case "plugin:path|resolve_directory":
                return "settings";
            case "plugin:path|join":
                return "settings/side-panel.json";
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

test("starts closed", async () => {
    mockSettingsFolder();
    expect((await readSidePanelView()).isOpen).toBe(false);
});

test("reads back the view it stored", async () => {
    mockSettingsFolder();
    await writeSidePanelView({ isOpen: true, width: 340 });
    expect(await readSidePanelView()).toEqual({ isOpen: true, width: 340 });
});

test.each(["not JSON", "[]", '{ "isOpen": true }', '{ "isOpen": "yes", "width": 300 }'])(
    "starts afresh when the stored view is damaged: %s",
    async (text) => {
        mockSettingsFolder(text);
        expect(await readSidePanelView()).toEqual(FIRST_SIDE_PANEL_VIEW);
    },
);
