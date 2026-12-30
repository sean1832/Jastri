import { appConfigDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile } from "./text-file";
import type { ThemeChoice } from "./window-theme";

/** What the user chose about Jastri itself. */
export interface Preferences {
    readonly theme: ThemeChoice;
}

/** Preferences on the first start of the app. */
export const FIRST_PREFERENCES: Preferences = { theme: "system" };

const THEMES: readonly unknown[] = ["system", "light", "dark"] satisfies readonly ThemeChoice[];

/**
 * Preferences as stored in the settings folder of the app. `window_theme.rs` reads the theme from the same file.
 *
 * @returns Last preferences, or those of the first start when none are stored.
 */
export async function readPreferences(): Promise<Preferences> {
    try {
        const file = await readTextFile(await buildPreferencesPath());
        const stored: unknown = JSON.parse(file.text);
        return isPreferences(stored) ? stored : FIRST_PREFERENCES;
    } catch {
        return FIRST_PREFERENCES; // a missing or damaged file must not stop the app from starting
    }
}

/**
 * Store the preferences in the settings folder of the app.
 *
 * @param preferences - Preferences to store.
 * @throws FileError when they cannot be written.
 */
export async function writePreferences(preferences: Preferences): Promise<void> {
    await writeTextFile(await buildPreferencesPath(), JSON.stringify(preferences, null, 2), "utf8", null);
}

async function buildPreferencesPath(): Promise<string> {
    return join(await appConfigDir(), "preferences.json");
}

function isPreferences(value: unknown): value is Preferences {
    return typeof value === "object" && value !== null && "theme" in value && THEMES.includes(value.theme);
}
