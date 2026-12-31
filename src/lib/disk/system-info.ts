import { invoke } from "@tauri-apps/api/core";
import { appConfigDir } from "@tauri-apps/api/path";

/** System that the app runs on. It names neither the user nor any file. */
export interface SystemInfo {
    /** Name and version, such as "Windows 11, build 26100". */
    readonly system: string;
    /** Kind of processor that the app was built for, such as "x86_64". */
    readonly architecture: string;
    /** Version of the browser that draws the window. Null when the system does not tell it. */
    readonly webViewVersion: string | null;
    readonly tauriVersion: string;
}

/**
 * System that the app runs on.
 *
 * @returns Name and versions, for a report about a problem.
 */
export function readSystemInfo(): Promise<SystemInfo> {
    return invoke<SystemInfo>("read_system_info");
}

/**
 * Folder of the theme, the panel sizes, and the recent files.
 *
 * @returns Path. It often holds the name of the user.
 */
export function readSettingsFolder(): Promise<string> {
    return appConfigDir();
}
