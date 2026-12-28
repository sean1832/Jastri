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
