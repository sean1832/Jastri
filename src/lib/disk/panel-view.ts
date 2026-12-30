import { appConfigDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile } from "./text-file";

/** A panel at an edge of the window. */
export type PanelName = "side-panel" | "navigation-panel";

/** A part of the navigation panel that opens and closes on its own. */
export type NavigationPart = "outline" | "templates";

/** How the user left a panel. */
export interface PanelView {
    readonly isOpen: boolean;
    /** In pixels. */
    readonly width: number;
    /** Closed parts of the navigation panel. Undefined while the user never closed one. */
    readonly closedParts?: readonly NavigationPart[];
    /** Height of the templates in the navigation panel, in pixels. Undefined while the user never changed it. */
    readonly templatesHeight?: number;
}

/** Panels on the first start of the app. */
export const FIRST_PANEL_VIEWS: Readonly<Record<PanelName, PanelView>> = {
    "side-panel": { isOpen: false, width: 280 },
    "navigation-panel": { isOpen: false, width: 220 },
};

/**
 * View of a panel as stored in the settings folder of the app.
 *
 * @param panel - Panel to read.
 * @returns Last view, or the one of the first start when none is stored.
 */
export async function readPanelView(panel: PanelName): Promise<PanelView> {
    try {
        const file = await readTextFile(await buildPanelPath(panel));
        const stored: unknown = JSON.parse(file.text);
        return isPanelView(stored) ? stored : FIRST_PANEL_VIEWS[panel];
    } catch {
        return FIRST_PANEL_VIEWS[panel]; // a missing or damaged file must not stop the app from starting
    }
}

/**
 * Store the view of a panel in the settings folder of the app.
 *
 * @param panel - Panel to store the view of.
 * @param view - View to store.
 * @throws FileError when it cannot be written.
 */
export async function writePanelView(panel: PanelName, view: PanelView): Promise<void> {
    await writeTextFile(await buildPanelPath(panel), JSON.stringify(view, null, 2), "utf8", null);
}

async function buildPanelPath(panel: PanelName): Promise<string> {
    return join(await appConfigDir(), `${panel}.json`);
}

function isPanelView(value: unknown): value is PanelView {
    return (
        typeof value === "object" &&
        value !== null &&
        "isOpen" in value &&
        typeof value.isOpen === "boolean" &&
        "width" in value &&
        typeof value.width === "number" &&
        (!("closedParts" in value) || isPartList(value.closedParts)) &&
        (!("templatesHeight" in value) || typeof value.templatesHeight === "number")
    );
}

function isPartList(value: unknown): value is NavigationPart[] {
    return Array.isArray(value) && value.every((part) => part === "outline" || part === "templates");
}
