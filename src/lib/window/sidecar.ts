import { FileError, readTextFile, writeTextFile } from "../disk/text-file";
import type { Encoding, Stamp } from "../disk/text-file";
import { readSchema, writeSchema } from "../document/schema";
import type { SavedSchema } from "../document/schema";
import { buildOpenErrorMessage } from "./file-errors";
import { findOutsideChange } from "./outside-change";
import type { OutsideChange } from "./outside-change";

/** What was found beside a data file. */
export type Sidecar = ReadSidecar | MissingSidecar | UnreadableSidecar;

/** A sidecar with templates and settings to use. */
export interface ReadSidecar {
    readonly kind: "read";
    readonly schema: SavedSchema;
    readonly encoding: Encoding;
    readonly stamp: Stamp;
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
    /** Null when the system refused to read the file. */
    readonly stamp: Stamp | null;
}

/**
 * Path of the sidecar of a data file.
 *
 * @param dataPath - Path of the data file.
 * @returns Path beside the data file.
 */
export function buildSidecarPath(dataPath: string): string {
    return `${dataPath}.jastri`; // not .json, or a program that loads a folder of JSON takes it for data
}

/**
 * Sidecar of a data file. It never throws, so the data still opens without its settings.
 *
 * @param dataPath - Path of the data file.
 * @returns Settings, or why there are none.
 */
export async function readSidecar(dataPath: string): Promise<Sidecar> {
    const path = buildSidecarPath(dataPath);
    let stamp: Stamp | null = null;
    try {
        const file = await readTextFile(path);
        stamp = file.stamp;
        return { kind: "read", schema: readSchema(file.text), encoding: file.encoding, stamp };
    } catch (error) {
        if (error instanceof FileError && error.kind === "notFound") {
            return { kind: "missing" };
        }
        return { kind: "unreadable", errorMessage: buildOpenErrorMessage(path, error), stamp };
    }
}

/**
 * Save templates and settings to the sidecar of a data file.
 *
 * @param dataPath - Path of the data file.
 * @param schema - Templates and settings to save.
 * @param sidecar - What was last found beside the data file.
 * @param isOverwriting - Whether to replace a sidecar that another program wrote since then.
 * @returns Sidecar as it is on disk now.
 * @throws FileError when the sidecar cannot be written, or another program wrote it.
 */
export async function writeSidecar(
    dataPath: string,
    schema: SavedSchema,
    sidecar: Sidecar,
    isOverwriting: boolean,
): Promise<ReadSidecar> {
    const path = buildSidecarPath(dataPath);
    const text = writeSchema(schema);
    let encoding: Encoding = "utf8";
    if (sidecar.kind === "read") {
        encoding = sidecar.encoding;
    }
    if (!isOverwriting && (await findSidecarChange(dataPath, sidecar)) === "changed") {
        throw new FileError("changedOnDisk");
    }

    let expectedStamp: Stamp | null = null;
    if (sidecar.kind !== "missing" && !isOverwriting) {
        expectedStamp = sidecar.stamp;
    }
    try {
        const stamp = await writeTextFile(path, text, encoding, expectedStamp);
        return { kind: "read", schema, encoding, stamp };
    } catch (error) {
        if (!(error instanceof FileError) || error.kind !== "notFound") {
            throw error;
        }
        const stamp = await writeTextFile(path, text, encoding, null); // deleted by another program
        return { kind: "read", schema, encoding, stamp };
    }
}

/**
 * Change that another program made to a sidecar.
 *
 * @param dataPath - Path of the data file.
 * @param sidecar - What was last found beside the data file.
 * @returns Change, null for none or when the system does not tell. A new sidecar counts as changed.
 */
export async function findSidecarChange(dataPath: string, sidecar: Sidecar): Promise<OutsideChange | null> {
    if (sidecar.kind === "unreadable" && sidecar.stamp === null) {
        return null; // nothing to compare with
    }
    let lastStamp: Stamp | null = null;
    if (sidecar.kind !== "missing") {
        lastStamp = sidecar.stamp;
    }
    return findOutsideChange(buildSidecarPath(dataPath), lastStamp);
}
