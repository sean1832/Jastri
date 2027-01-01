import { invoke, isTauri } from "@tauri-apps/api/core";

// https://developer.mozilla.org/en-US/docs/Web/API/EyeDropper. TypeScript has no types for it, as only Chromium has it
interface EyeDropper {
    readonly open: () => Promise<{ readonly sRGBHex: string }>;
}

declare global {
    interface Window {
        readonly EyeDropper?: new () => EyeDropper;
    }
}

/**
 * Whether the user can pick a color from the screen.
 *
 * @returns True in the app, and in a browser with an eyedropper of its own.
 */
export function canPickScreenColor(): boolean {
    return window.EyeDropper !== undefined || isTauri();
}

/**
 * Color of the pixel that the user picks, anywhere on the screen.
 *
 * @returns Color such as `#3994bc`. Null when the user cancels.
 * @throws When the system has no eyedropper or refuses it.
 */
export async function pickScreenColor(): Promise<string | null> {
    if (window.EyeDropper === undefined) {
        return invoke<string | null>("pick_screen_color"); // WebKit, on macOS and Linux
    }
    try {
        const { sRGBHex } = await new window.EyeDropper().open();
        return sRGBHex;
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
            return null; // Escape
        }
        throw error;
    }
}
