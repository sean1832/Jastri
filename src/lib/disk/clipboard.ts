import { readText } from "@tauri-apps/plugin-clipboard-manager";

/**
 * Text on the clipboard, without the question that a web page would show.
 *
 * @returns Text, empty when the clipboard is empty or holds something else, such as an image.
 */
export async function readClipboard(): Promise<string> {
    try {
        return await readText();
    } catch {
        return ""; // no text there is an error to the plugin
    }
}
