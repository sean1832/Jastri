import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Ask before the window closes.
 *
 * @param confirmClose - Whether the window may close. Must not throw, or the window stays open.
 * @returns Function that stops asking.
 */
export function guardWindowClose(confirmClose: () => Promise<boolean>): () => Promise<void> {
    const listening = getCurrentWindow().onCloseRequested(async (event) => {
        const isConfirmed = await confirmClose();
        if (!isConfirmed) {
            event.preventDefault();
        }
    });

    return async () => {
        const stop = await listening;
        await stop();
    };
}
