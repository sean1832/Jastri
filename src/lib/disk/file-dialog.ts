import { open, save } from "@tauri-apps/plugin-dialog";

/**
 * File the user picked to open.
 *
 * @returns Path of the file. Null when the user cancels.
 */
export async function chooseOpenPath(): Promise<string | null> {
    // no filter: macOS would then block JSON files with other endings, such as .webmanifest
    return open({ multiple: false, directory: false });
}

/**
 * Place the user picked to save a file. The system asks before replacing another file.
 *
 * @param startPath - Path or file name the dialog starts with.
 * @returns Path to save to. Null when the user cancels.
 */
export async function chooseSavePath(startPath: string): Promise<string | null> {
    if (!startPath.toLowerCase().endsWith(".json")) {
        return save({ defaultPath: startPath }); // a JSON filter could change the ending
    }
    return save({
        defaultPath: startPath,
        filters: [{ name: "JSON", extensions: ["json"] }],
    });
}
