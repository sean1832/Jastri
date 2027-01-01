/**
 * Open a web page in a new tab. Stands in for the Tauri plugin of the app.
 *
 * @param url - Address of the page.
 */
export async function openUrl(url: string): Promise<void> {
    window.open(url, "_blank", "noopener");
}
