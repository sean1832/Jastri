import { appConfigDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile } from "./text-file";

/** How the user left the side panel. */
export interface SidePanelView {
    readonly isOpen: boolean;
    /** In pixels. */
    readonly width: number;
}

/** Side panel on the first start of the app. */
export const FIRST_SIDE_PANEL_VIEW: SidePanelView = { isOpen: false, width: 280 };

/**
 * Side panel as stored in the settings folder of the app.
 *
 * @returns Last view, or the one of the first start when none is stored.
 */
export async function readSidePanelView(): Promise<SidePanelView> {
    try {
        const file = await readTextFile(await buildSidePanelPath());
        const stored: unknown = JSON.parse(file.text);
        return isSidePanelView(stored) ? stored : FIRST_SIDE_PANEL_VIEW;
    } catch {
        return FIRST_SIDE_PANEL_VIEW; // a missing or damaged file must not stop the app from starting
    }
}

/**
 * Store the view of the side panel in the settings folder of the app.
 *
 * @param view - View to store.
 * @throws FileError when it cannot be written.
 */
export async function writeSidePanelView(view: SidePanelView): Promise<void> {
    await writeTextFile(await buildSidePanelPath(), JSON.stringify(view, null, 2), "utf8", null);
}

async function buildSidePanelPath(): Promise<string> {
    return join(await appConfigDir(), "side-panel.json");
}

function isSidePanelView(value: unknown): value is SidePanelView {
    return (
        typeof value === "object" &&
        value !== null &&
        "isOpen" in value &&
        typeof value.isOpen === "boolean" &&
        "width" in value &&
        typeof value.width === "number"
    );
}
