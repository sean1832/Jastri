import type { FileProblem } from "./system-access";

/** Why a file path has no preview. An image can also be damaged, and a relative path needs a folder to start from. */
export type PreviewProblem = FileProblem | "damagedImage" | "unsavedFile";

/** Message below a file path. */
export interface FileNote {
    readonly text: string;
    /** Whether the path must be fixed. False when it may be right. */
    readonly isMistake: boolean;
}

/** What a message names. */
interface NoteSubject {
    /** Full path that the app looked for. */
    readonly path: string;
    /** Name of the other computer that holds the file. Null for a file on this one. */
    readonly computer: string | null;
    /** Label of the button that shows the file. */
    readonly showLabel: string;
}

/**
 * Message that says why a file path has no preview.
 *
 * @param problem - What went wrong.
 * @param subject - Names for the message.
 * @returns Message for the user.
 */
export function buildFileNote(problem: PreviewProblem, { path, computer, showLabel }: NoteSubject): FileNote {
    switch (problem) {
        case "notFound":
            return { text: `No file at ${path}.`, isMistake: true };
        case "folder":
            return { text: "This is the path of a folder, not of a file.", isMistake: true };
        case "permissionDenied":
            return { text: "Your system does not let Jastri read this file.", isMistake: true };
        case "otherComputer": {
            const place = computer === null ? "another computer" : `another computer (${computer})`;
            const text = `No preview, as this file is on ${place}. Jastri only connects to it when you click "${showLabel}".`;
            return { text, isMistake: false };
        }
        case "tooLarge":
            return { text: "No preview, as this image is larger than 20 MB.", isMistake: false };
        case "damagedImage":
            return { text: "No preview, as this file could not be read as an image.", isMistake: false };
        case "unsavedFile":
            return { text: "Save the JSON file first. This path starts at its folder.", isMistake: false };
        case "other":
            return { text: "No preview, as your system could not read this file.", isMistake: false };
        default:
            return problem satisfies never;
    }
}

/**
 * Label of the button that shows a file, with the name that the system gives its file manager.
 *
 * @param userAgent - Name of the web view, which tells the system.
 * @returns Label such as "Show in Explorer".
 */
export function getShowFileLabel(userAgent: string): string {
    if (userAgent.includes("Windows")) {
        return "Show in Explorer";
    }
    return userAgent.includes("Mac") ? "Show in Finder" : "Show in file manager";
}

/**
 * Dimensions of an image and the size of its file.
 *
 * @param widthPixels - Width of the image. 0 when it has none, such as for some SVG files.
 * @param heightPixels - Height of the image.
 * @param sizeBytes - Size of the file.
 * @returns Text such as "1200 x 800, 240 KB".
 */
export function describeImage(widthPixels: number, heightPixels: number, sizeBytes: number): string {
    const kilobytes = Math.max(1, Math.round(sizeBytes / 1024)); // counted as in Explorer
    const size = kilobytes < 1024 ? `${kilobytes} KB` : `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`;
    return widthPixels === 0 || heightPixels === 0 ? size : `${widthPixels} x ${heightPixels}, ${size}`;
}

/**
 * Message after the style of a field of file paths changed.
 *
 * @param changedCount - Number of paths that changed, at least 1.
 * @returns One sentence.
 */
export function buildPathStyleMessage(changedCount: number): string {
    return `Changed ${changedCount === 1 ? "1 file path" : `${changedCount} file paths`}.`;
}
