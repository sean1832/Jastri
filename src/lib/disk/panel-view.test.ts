import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { FIRST_PANEL_VIEWS, readPanelView, writePanelView } from "./panel-view";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

/** Stand-in for the settings folder. It holds the text of the side panel's view, or no file. */
function mockSettingsFolder(storedText?: string): void {
    const stamp = { modifiedMicroseconds: 0, sizeBytes: 0 };
    const texts = new Map<string, string>();
    if (storedText !== undefined) {
        texts.set("settings/side-panel.json", storedText);
    }
    mockIPC((command, values) => {
        switch (command) {
            case "plugin:path|resolve_directory":
                return "settings";
            case "plugin:path|join":
                return (values as { paths: string[] }).paths.join("/"); // sent by join
            case "read_text_file": {
                const text = texts.get((values as { path: string }).path); // sent by readTextFile
                if (text === undefined) {
                    return Promise.reject({ kind: "notFound" });
                }
                return { text, encoding: "utf8", stamp };
            }
            case "write_text_file": {
                const { path, text } = values as { path: string; text: string }; // sent by writeTextFile
                texts.set(path, text);
                return stamp;
            }
            default:
                throw new Error(`Command must be mocked: ${command}`);
        }
    });
}

test("starts closed", async () => {
    mockSettingsFolder();
    expect((await readPanelView("side-panel")).isOpen).toBe(false);
    expect((await readPanelView("navigation-panel")).isOpen).toBe(false);
});

test("reads back the view it stored for each panel", async () => {
    mockSettingsFolder();
    await writePanelView("side-panel", { isOpen: true, width: 340 });
    await writePanelView("navigation-panel", { isOpen: true, width: 200 });
    expect(await readPanelView("side-panel")).toEqual({ isOpen: true, width: 340 });
    expect(await readPanelView("navigation-panel")).toEqual({ isOpen: true, width: 200 });
});

test("reads back the closed parts of the navigation panel", async () => {
    mockSettingsFolder();
    await writePanelView("navigation-panel", { isOpen: true, width: 200, closedParts: ["templates"] });
    expect(await readPanelView("navigation-panel")).toEqual({ isOpen: true, width: 200, closedParts: ["templates"] });
});

test("reads back the height of the templates", async () => {
    mockSettingsFolder();
    await writePanelView("navigation-panel", { isOpen: true, width: 200, templatesHeight: 260 });
    expect(await readPanelView("navigation-panel")).toEqual({ isOpen: true, width: 200, templatesHeight: 260 });
});

test.each([
    "not JSON",
    "[]",
    '{ "isOpen": true }',
    '{ "isOpen": "yes", "width": 300 }',
    '{ "isOpen": true, "width": 300, "closedParts": ["files"] }',
    '{ "isOpen": true, "width": 300, "templatesHeight": "high" }',
])("starts afresh when the stored view is damaged: %s", async (text) => {
    mockSettingsFolder(text);
    expect(await readPanelView("side-panel")).toEqual(FIRST_PANEL_VIEWS["side-panel"]);
});
