import type { JsonFile } from "./json";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";

/** The content of a file, with the settings of its fields. */
export interface JastriDocument extends JsonFile {
    readonly rootShape: Shape;
}

/**
 * Document made of a file and its settings.
 *
 * @param json - Content of the file.
 * @param rootShape - Settings of the root and of everything in it. None by default.
 * @returns New document.
 */
export function buildDocument(json: JsonFile, rootShape: Shape = EMPTY_SHAPE): JastriDocument {
    return { ...json, rootShape };
}
