import { invoke, isTauri } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

// kinds of PreviewError in file_preview.rs
const PROBLEMS = ["notFound", "folder", "permissionDenied", "otherComputer", "tooLarge", "other"] as const;

/** Why a file was not read. */
export type FileProblem = (typeof PROBLEMS)[number];

/** What is at a path. */
export type FilePreview =
    | { readonly kind: "image"; readonly image: Blob }
    /** The file exists. Its content was not read. */
    | { readonly kind: "file" }
    | { readonly kind: "problem"; readonly problem: FileProblem };

/**
 * Whether the files of the user can be picked and read.
 *
 * @returns False in a browser.
 */
export function canReadFiles(): boolean {
    return isTauri();
}

/**
 * Image in a file, or whether the file is there.
 *
 * @param path - Full path of the file. It is not followed to another computer.
 * @param folder - Full path of the folder of the JSON file. Files in the same shared folder are read too. Null while the
 * JSON file was never saved.
 * @param imageType - Media type of an image. Null for a file whose content is not read.
 * @returns Image, file, or the reason why there is none.
 */
export async function readPreview(path: string, folder: string | null, imageType: string | null): Promise<FilePreview> {
    let bytes: ArrayBuffer;
    try {
        bytes = await invoke<ArrayBuffer>("read_preview", { path, folder, isImage: imageType !== null });
    } catch (reason) {
        return { kind: "problem", problem: findProblem(reason) };
    }
    return imageType === null ? { kind: "file" } : { kind: "image", image: new Blob([bytes], { type: imageType }) };
}

/**
 * Show a file in the file manager of the system. It is not opened, as that could start a program.
 *
 * @param path - Full path of the file.
 * @throws When there is no such file, or the system has no file manager.
 */
export function showFile(path: string): Promise<void> {
    return revealItemInDir(path);
}

// Tauri gives a plain text when it refused the call itself
function findProblem(reason: unknown): FileProblem {
    if (typeof reason !== "object" || reason === null || !("kind" in reason)) {
        return "other";
    }
    return PROBLEMS.find((problem) => problem === reason.kind) ?? "other";
}
