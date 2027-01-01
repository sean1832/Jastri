/** How a file path is written. */
export interface PathStyle {
    /** Whether a picked file gets its full path. Undefined for a path from the folder of the JSON file. */
    readonly isFullPath?: boolean;
}

/** Full path in its parts. */
interface SplitPath {
    /** Start of the path with a slash at the end, such as `D:\`, `/`, or `\\server\photos\`. */
    readonly root: string;
    /** Names of the folders and the file after the root, without `.` and `..`. */
    readonly names: readonly string[];
}

const DRIVE = /^([a-z]:)(?:[\\/]|$)/i;
const NETWORK_ROOT = /^[\\/]{2}([^\\/]+)(?:[\\/]+([^\\/]+))?/; // https://learn.microsoft.com/en-us/dotnet/standard/io/file-path-formats#unc-paths

// formats that the web view of every system can show
const IMAGE_TYPES: ReadonlyMap<string, string> = new Map([
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["jpeg", "image/jpeg"],
    ["gif", "image/gif"],
    ["webp", "image/webp"],
    ["bmp", "image/bmp"],
    ["ico", "image/x-icon"],
    ["svg", "image/svg+xml"],
]);

/**
 * Whether a text is a full path, of any system.
 *
 * @param text - File path.
 * @returns True for a path that starts at a drive, at `/`, or at another computer.
 */
export function isFullPath(text: string): boolean {
    return DRIVE.test(text) || /^[\\/]/.test(text);
}

/**
 * Full path that a file path leads to.
 *
 * @param text - Relative or full path.
 * @param folder - Full path of the folder of the JSON file. Null while the file was never saved.
 * @returns Path with the slashes of its system. Null for a relative path without a folder to start from.
 */
export function resolveFilePath(text: string, folder: string | null): string | null {
    const start = folder === null ? null : splitFullPath(folder);
    const isWindows = start !== null && start.root !== "/";
    const isOnSameDrive = /^[\\/](?![\\/])/.test(text); // on Windows, a path such as \site has the drive of the folder
    if (isWindows && isOnSameDrive) {
        return joinPath({ root: start.root, names: followNames([], text.split(/[\\/]+/)) });
    }
    const split = splitFullPath(text);
    if (split !== null) {
        return joinPath(split);
    }
    if (start === null) {
        return null;
    }
    return joinPath({ root: start.root, names: followNames(start.names, text.split(getSeparators(start.root))) });
}

/**
 * Text of a file path in the style of its field.
 *
 * @param text - Relative or full path.
 * @param folder - Full path of the folder of the JSON file. Null while the file was never saved.
 * @param style - Style to write the path in.
 * @returns Path to the same file. The same text when it has the style already, or when the file has no such path, such
 * as a relative one to another drive.
 */
export function restyleFilePath(text: string, folder: string | null, style: PathStyle): string {
    if (text === "" || folder === null || isFullPath(text) === (style.isFullPath === true)) {
        return text;
    }
    const path = resolveFilePath(text, folder);
    if (path === null) {
        return text;
    }
    return style.isFullPath ? path : (buildRelativePath(path, folder) ?? text);
}

/**
 * Relative path that leads to the same file from another folder.
 *
 * @param text - Relative or full path.
 * @param oldFolder - Full path of the folder that the path starts at.
 * @param newFolder - Full path of the folder to start from.
 * @returns New path, a full one when the new folder is on another drive. A full path and a blank text stay.
 */
export function moveFilePath(text: string, oldFolder: string, newFolder: string): string {
    const path = resolveFilePath(text, oldFolder);
    if (text === "" || isFullPath(text) || path === null) {
        return text;
    }
    return buildRelativePath(path, newFolder) ?? path;
}

/**
 * Name of the other computer that a path leads to. Reading such a path connects to it.
 *
 * @param path - Full path.
 * @param folder - Full path of the folder of the JSON file. Null while the file was never saved.
 * @returns Name, such as `server` for `\\server\photos\cup.png`. Null for a path on this computer, and for one in the
 * shared folder that the user opened the JSON file from.
 */
export function findOtherComputer(path: string, folder: string | null): string | null {
    const computer = NETWORK_ROOT.exec(path)?.[1];
    if (computer === undefined) {
        return null;
    }
    const start = folder === null ? null : splitFullPath(folder);
    const isSameShare = start !== null && isSameName(start.root, splitFullPath(path)?.root ?? "", true);
    return isSameShare ? null : computer;
}

/**
 * Name of the file at the end of a path.
 *
 * @param text - Relative or full path.
 * @returns Name with its ending. Empty for a path that ends with a slash.
 */
export function findFileName(text: string): string {
    return text.slice(Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\")) + 1);
}

/**
 * Media type of an image, by the ending of its name.
 *
 * @param text - Relative or full path.
 * @returns Type such as `image/png`. Null for a file that the app cannot show as an image.
 */
export function findImageType(text: string): string | null {
    const name = findFileName(text);
    const ending = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    return name.includes(".") ? (IMAGE_TYPES.get(ending) ?? null) : null;
}

// null for a file on another drive or computer
function buildRelativePath(path: string, folder: string): string | null {
    const target = splitFullPath(path);
    const start = splitFullPath(folder);
    if (target === null || start === null) {
        return null;
    }
    const isWindows = start.root !== "/";
    if (!isSameName(target.root, start.root, isWindows)) {
        return null;
    }
    let sharedCount = 0;
    while (
        sharedCount < Math.min(start.names.length, target.names.length - 1) &&
        isSameName(start.names[sharedCount], target.names[sharedCount], isWindows)
    ) {
        sharedCount += 1;
    }
    const stepsUp = start.names.slice(sharedCount).map(() => "..");
    return [...stepsUp, ...target.names.slice(sharedCount)].join("/");
}

// null for a relative path
function splitFullPath(path: string): SplitPath | null {
    const drive = DRIVE.exec(path)?.[1];
    if (drive !== undefined) {
        return { root: `${drive}\\`, names: followNames([], path.slice(drive.length).split(/[\\/]+/)) };
    }
    const network = NETWORK_ROOT.exec(path);
    if (network !== null) {
        const [start, computer, share] = network;
        const root = share === undefined ? `\\\\${computer}\\` : `\\\\${computer}\\${share}\\`;
        return { root, names: followNames([], path.slice(start.length).split(/[\\/]+/)) };
    }
    return path.startsWith("/") ? { root: "/", names: followNames([], path.split("/")) } : null;
}

function joinPath({ root, names }: SplitPath): string {
    return root + names.join(root === "/" ? "/" : "\\");
}

// a name may hold a backslash on macOS and Linux
function getSeparators(root: string): RegExp {
    return root === "/" ? /\/+/ : /[\\/]+/;
}

// stops at the root, as the system does
function followNames(start: readonly string[], steps: readonly string[]): readonly string[] {
    const names = [...start];
    for (const step of steps) {
        if (step === "..") {
            names.pop();
        } else if (step !== "" && step !== ".") {
            names.push(step);
        }
    }
    return names;
}

function isSameName(name: string, otherName: string, isWindows: boolean): boolean {
    return isWindows ? name.toLowerCase() === otherName.toLowerCase() : name === otherName;
}
