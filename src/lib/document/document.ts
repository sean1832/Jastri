import type { JsonFile } from "./json";
import { EMPTY_SCHEMA } from "./schema";
import type { Schema } from "./schema";

/** The content of a file, with its templates and settings. */
export interface JastriDocument extends JsonFile {
    readonly schema: Schema;
}

/**
 * Document made of a file and its schema.
 *
 * @param json - Content of the file.
 * @param schema - Templates and settings of the file. None by default.
 * @returns New document.
 */
export function buildDocument(json: JsonFile, schema: Schema = EMPTY_SCHEMA): JastriDocument {
    return { ...json, schema };
}
