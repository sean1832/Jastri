/** Folder and name of a file. */
export interface PathParts {
    /** Folder without a slash at the end. Empty when the path has no folder. */
    readonly folder: string;
    readonly name: string;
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
