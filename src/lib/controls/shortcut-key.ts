/** Whether the app runs on macOS. */
export const IS_MAC = navigator.userAgent.includes("Mac");

/** Key held for shortcuts, for showing on screen. */
export const SHORTCUT_KEY = IS_MAC ? "Cmd" : "Ctrl";
