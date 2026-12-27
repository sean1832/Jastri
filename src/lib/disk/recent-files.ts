import { appConfigDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile } from "./text-file";

const RECENT_FILES_MAX = 10;

/** A file the user opened or saved before. */
export interface RecentFile {
    readonly path: string;
    /** Last time it was opened, in ISO 8601. */
    readonly openedAt: string;
}

/**
 * Recent files from the settings folder of the app.
 *
 * @returns Recent files, newest first. Empty when none are stored.
 */
export async function readRecentFiles(): Promise<readonly RecentFile[]> {
    try {
        const file = await readTextFile(await buildRecentFilesPath());
        const stored: unknown = JSON.parse(file.text);
        if (!Array.isArray(stored)) {
            return [];
        }
        return stored.filter(isRecentFile);
    } catch {
        return []; // a missing or damaged list must not stop the app from starting
    }
}

/**
 * Store the recent files in the settings folder of the app.
 *
 * @param recentFiles - Recent files, newest first.
 * @throws FileError when the list cannot be written.
 */
export async function writeRecentFiles(recentFiles: readonly RecentFile[]): Promise<void> {
    const text = JSON.stringify(recentFiles, null, 2);
    await writeTextFile(await buildRecentFilesPath(), text, "utf8", null);
}

/**
 * Recent files with one file moved or added to the front.
 *
 * @param recentFiles - Recent files, newest first.
 * @param path - File that was just opened.
 * @param openedAt - Time it was opened.
 * @returns New list, newest first, at most 10 files.
 */
export function addRecentFile(recentFiles: readonly RecentFile[], path: string, openedAt: Date): readonly RecentFile[] {
    const others = recentFiles.filter((file) => file.path !== path);
    const added: RecentFile = { path, openedAt: openedAt.toISOString() };
    return [added, ...others].slice(0, RECENT_FILES_MAX);
}

async function buildRecentFilesPath(): Promise<string> {
    return join(await appConfigDir(), "recent-files.json");
}

function isRecentFile(value: unknown): value is RecentFile {
    return (
        typeof value === "object" &&
        value !== null &&
        "path" in value &&
        typeof value.path === "string" &&
        "openedAt" in value &&
        typeof value.openedAt === "string"
    );
}
