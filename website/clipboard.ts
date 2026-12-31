/**
 * Text on the clipboard. The browser may ask the visitor first. Stands in for the Tauri plugin of the app.
 *
 * @returns Text on the clipboard.
 * @throws DOMException when the visitor or the browser refuses.
 */
export function readText(): Promise<string> {
    return navigator.clipboard.readText();
}
