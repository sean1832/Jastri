import type { JsonFile } from "./json";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";

/** The content of a file, with the settings of its fields. */
export interface JastriDocument extends JsonFile {
    readonly rootShape: Shape;
}

/**
 * Document without settings.
 *
 * @param json - Content of the file.
 * @returns New document.
 */
export function buildDocument(json: JsonFile): JastriDocument {
    return { ...json, rootShape: EMPTY_SHAPE };
}
