import { getCurrentWebview } from "@tauri-apps/api/webview";

/** What happens as files are dragged over the window. */
export interface FileDropCallbacks {
    /** Files are now over the window, or have left it. */
    readonly onHover: (isOver: boolean) => void;
    /** Files were dropped. Holds at least one path. */
    readonly onDrop: (paths: readonly string[]) => void;
}

/**
 * Follow files that are dragged over the window or dropped on it.
 *
 * @param callbacks - What to do on each change.
 * @returns Function that stops following.
 */
export function followFileDrop(callbacks: FileDropCallbacks): () => Promise<void> {
    const listening = getCurrentWebview().onDragDropEvent(({ payload }) => {
        switch (payload.type) {
            case "enter":
                callbacks.onHover(payload.paths.length > 0); // dragged text has no paths
                break;
            case "over":
                break;
            case "leave":
                callbacks.onHover(false);
                break;
            case "drop":
                callbacks.onHover(false);
                if (payload.paths.length > 0) {
                    callbacks.onDrop(payload.paths);
                }
                break;
            default:
                payload satisfies never;
        }
    });

    return async () => {
        const stop = await listening;
        await stop();
    };
}
