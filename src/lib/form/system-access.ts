/** What the boxes of a form can ask of the system. */
export interface SystemAccess {
    /** Color that the user picks from the screen, null when they cancel. Undefined where there is no eyedropper. */
    readonly pickScreenColor?: () => Promise<string | null>;
    /** Open a web address in the browser of the user. */
    readonly openWebPage: (url: string) => Promise<void>;
    /** Full path of the folder of the JSON file. Null while the file was never saved. */
    readonly folder: string | null;
}
