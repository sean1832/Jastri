import { FileError } from "../disk/text-file";
import { JsonError } from "../document/json";
import { SchemaError } from "../document/schema";
import { splitPath } from "./path-parts";

/**
 * Message that says why a file was not opened.
 *
 * @param path - File the user tried to open.
 * @param error - What was thrown.
 * @returns Message for the screen.
 */
export function buildOpenErrorMessage(path: string, error: unknown): string {
    const { name } = splitPath(path);
    if (error instanceof JsonError) {
        return `${name} must be valid JSON. ${error.message}`; // names the line
    }
    if (error instanceof SchemaError) {
        return `${name} must be a schema file. ${error.message}`; // names the part
    }
    if (error instanceof FileError) {
        return buildFileErrorMessage(name, error);
    }
    return `${name} was not opened. ${String(error)}`;
}

/**
 * Message that says why a file was not saved.
 *
 * @param path - File the user tried to save.
 * @param error - What was thrown.
 * @returns Message for the screen.
 */
export function buildSaveErrorMessage(path: string, error: unknown): string {
    const { name } = splitPath(path);
    if (error instanceof FileError && error.kind === "permissionDenied") {
        return `${name} must be a file that you are allowed to change. Use Save As to keep your changes in another file.`;
    }
    if (error instanceof Error) {
        return `${name} was not saved. ${error.message}`;
    }
    return `${name} was not saved. ${String(error)}`;
}

/**
 * Message that says why a sidecar was not saved. The data file was saved before it.
 *
 * @param path - Sidecar the user tried to save.
 * @param error - What was thrown.
 * @returns Message for the screen.
 */
export function buildSidecarErrorMessage(path: string, error: unknown): string {
    const { name } = splitPath(path);
    if (error instanceof FileError && error.kind === "permissionDenied") {
        return `Field settings were not saved. ${name} must be a file that you are allowed to change.`;
    }
    if (error instanceof Error) {
        return `Field settings were not saved to ${name}. ${error.message}`;
    }
    return `Field settings were not saved to ${name}. ${String(error)}`;
}

function buildFileErrorMessage(name: string, error: FileError): string {
    switch (error.kind) {
        case "notFound":
            return `${name} must exist. It was moved, renamed, or deleted.`;
        case "permissionDenied":
            return `${name} must be a file that you are allowed to read.`;
        case "unsupportedEncoding":
            return `${name} must be a text file in UTF-8, or in UTF-16 with a byte order mark.`;
        case "changedOnDisk": // only a save gives this one
        case "other":
            return `${name} was not opened. ${error.message}`;
        default:
            return error.kind satisfies never;
    }
}
