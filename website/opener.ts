/**
 * Open a web page in a new tab. Stands in for the Tauri plugin of the app.
 *
 * @param url - Address of the page.
 */
export async function openUrl(url: string): Promise<void> {
    window.open(url, "_blank", "noopener");
}

/**
 * Show a file in the file manager. Only the app calls it, as a browser has no file paths.
 *
 * @throws Always.
 */
export async function revealItemInDir(): Promise<void> {
    throw new Error("File manager must be that of a desktop app.");
}
