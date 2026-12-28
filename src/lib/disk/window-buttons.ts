import { getCurrentWindow } from "@tauri-apps/api/window";

/** Minimize the window. */
export function minimizeWindow(): Promise<void> {
    return getCurrentWindow().minimize();
}

/** Maximize the window, or restore it when it is maximized. */
export function toggleMaximizedWindow(): Promise<void> {
    return getCurrentWindow().toggleMaximize();
}

/** Ask the window to close. `guardWindowClose` may keep it open. */
export function closeWindow(): Promise<void> {
    return getCurrentWindow().close();
}

/**
 * Follow whether the window is maximized.
 *
 * @param onChange - Receives the state at the start and after each resize.
 * @returns Function that stops following.
 */
export function followMaximized(onChange: (isMaximized: boolean) => void): () => Promise<void> {
    const currentWindow = getCurrentWindow();

    async function report(): Promise<void> {
        onChange(await currentWindow.isMaximized());
    }

    void report();
    const listening = currentWindow.onResized(report); // Tauri has no event of its own for this

    return async () => {
        const stop = await listening;
        await stop();
    };
}
