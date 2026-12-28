/** Folder and name of a file. */
export interface PathParts {
    /** Folder without a slash at the end. Empty when the path has no folder. */
    readonly folder: string;
    readonly name: string;
}

const WINDOWS_PATH = /^(?:[a-z]:|\\\\)/i; // drive letter or network share

/**
 * Whether two paths lead to the same file. Windows ignores the case of letters.
 *
 * @param path - Full path.
 * @param otherPath - Full path from the same system.
 * @returns True for the same path. Links are not followed.
 */
export function isSamePath(path: string, otherPath: string): boolean {
    if (WINDOWS_PATH.test(path)) {
        return path.toLowerCase() === otherPath.toLowerCase();
    }
    return path === otherPath;
}

/**
 * Folder and name of a file, for showing on screen.
 *
 * @param path - Path from Windows, macOS, or Linux.
 * @returns Folder and name.
 */
export function splitPath(path: string): PathParts {
    const slashIndex = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    return {
        folder: path.slice(0, Math.max(slashIndex, 0)),
        name: path.slice(slashIndex + 1),
    };
}

/**
 * Folder that tells a file from others with the same name, as short as it can be.
 *
 * @param path - Path of the file.
 * @param otherPaths - Paths of the other files.
 * @returns Last folder, with more folders before it when those are the same. Empty when no other file has the name.
 */
export function findFolderHint(path: string, otherPaths: readonly string[]): string {
    const { folder, name } = splitPath(path);
    const sameNames = otherPaths.map((otherPath) => splitPath(otherPath)).filter((other) => other.name === name);
    if (sameNames.length === 0) {
        return "";
    }
    const depth = folder.split(/[\\/]/).length;
    for (let count = 1; count < depth; count += 1) {
        const hint = takeLastFolders(folder, count);
        if (sameNames.every((other) => takeLastFolders(other.folder, count) !== hint)) {
            return hint;
        }
    }
    return folder;
}

function takeLastFolders(folder: string, count: number): string {
    const separator = folder.includes("\\") ? "\\" : "/";
    return folder.split(separator).slice(-count).join(separator);
}
