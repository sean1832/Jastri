import { open, save } from "@tauri-apps/plugin-dialog";

/**
 * Files the user picked to open.
 *
 * @returns Paths of the files. Empty when the user cancels.
 */
export async function chooseOpenPaths(): Promise<readonly string[]> {
    // no filter: macOS would then block JSON files with other endings, such as .webmanifest
    const paths = await open({ multiple: true, directory: false });
    return paths ?? [];
}

/**
 * File the user picked for a field that holds a path.
 *
 * @param startPath - Full path of the file or folder that the dialog starts at. Undefined for the last folder.
 * @returns Full path of the file. Null when the user cancels.
 */
export function chooseFilePath(startPath?: string): Promise<string | null> {
    return open({ multiple: false, directory: false, defaultPath: startPath });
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
