import { FileError, readTextFile } from "../disk/text-file";
import { readSchema } from "../document/schema";
import type { Shape } from "../document/shape";
import { buildOpenErrorMessage } from "./file-errors";

/** What was found beside a data file. */
export type Sidecar = ReadSidecar | MissingSidecar | UnreadableSidecar;

/** A sidecar with settings to use. */
export interface ReadSidecar {
    readonly kind: "read";
    readonly rootShape: Shape;
}

/** No sidecar beside the data file. */
export interface MissingSidecar {
    readonly kind: "missing";
}

/** A sidecar that is there, but whose settings cannot be used. */
export interface UnreadableSidecar {
    readonly kind: "unreadable";
    /** Reason to show on screen. */
    readonly errorMessage: string;
}

/**
 * Sidecar of a data file. It never throws, so the data still opens without its settings.
 *
 * @param dataPath - Path of the data file.
 * @returns Settings, or why there are none.
 */
export async function readSidecar(dataPath: string): Promise<Sidecar> {
    const path = `${dataPath}.jastri`;
    try {
        const { text } = await readTextFile(path);
        return { kind: "read", rootShape: readSchema(text) };
    } catch (error) {
        if (error instanceof FileError && error.kind === "notFound") {
            return { kind: "missing" };
        }
        return { kind: "unreadable", errorMessage: buildOpenErrorMessage(path, error) };
    }
}
