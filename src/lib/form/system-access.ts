/** Why a file has no preview. */
export type FileProblem = "notFound" | "folder" | "permissionDenied" | "otherComputer" | "tooLarge" | "other";

/** What was found at a file path. */
export type FilePreview =
    | { readonly kind: "image"; readonly image: Blob }
    /** The file exists, and is not shown. */
    | { readonly kind: "file" }
    | { readonly kind: "problem"; readonly problem: FileProblem };

/** Files of the user, for a box that holds a file path. */
export interface FileAccess {
    /**
     * Let the user pick a file.
     *
     * @param startPath - Full path of the file or folder that the dialog starts at. Undefined for the last folder.
     * @returns Full path. Null when the user cancels.
     */
    readonly choose: (startPath?: string) => Promise<string | null>;
    /**
     * Look at a file.
     *
     * @param path - Full path of the file.
     * @param folder - Full path of the folder of the JSON file. Null while the file was never saved.
     * @param imageType - Media type of an image. Null for a file that is only looked for.
     * @returns Image, or whether the file is there.
     */
    readonly readPreview: (path: string, folder: string | null, imageType: string | null) => Promise<FilePreview>;
    /**
     * Show a file in the file manager of the system. It is not opened.
     *
     * @param path - Full path of the file.
     */
    readonly show: (path: string) => Promise<void>;
}

/** What the boxes of a form can ask of the system. */
export interface SystemAccess {
    /** Color that the user picks from the screen, null when they cancel. Undefined where there is no eyedropper. */
    readonly pickScreenColor?: () => Promise<string | null>;
    /** Open a web address in the browser of the user. */
    readonly openWebPage: (url: string) => Promise<void>;
    /** Undefined in a browser, which has no file paths. */
    readonly files?: FileAccess;
    /** Full path of the folder of the JSON file. Null while the file was never saved. */
    readonly folder: string | null;
}
