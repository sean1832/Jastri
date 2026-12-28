import { FileError, readStamp, readTextFile, writeTextFile } from "../disk/text-file";
import type { Encoding, Stamp } from "../disk/text-file";
import { readSchema, writeSchema } from "../document/schema";
import type { Shape } from "../document/shape";
import { buildOpenErrorMessage } from "./file-errors";

/** What was found beside a data file. */
export type Sidecar = ReadSidecar | MissingSidecar | UnreadableSidecar;

/** A sidecar with settings to use. */
export interface ReadSidecar {
    readonly kind: "read";
    readonly rootShape: Shape;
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
    try {
        const { text, encoding, stamp } = await readTextFile(path);
        return { kind: "read", rootShape: readSchema(text), encoding, stamp };
    } catch (error) {
        if (error instanceof FileError && error.kind === "notFound") {
            return { kind: "missing" };
        }
        return { kind: "unreadable", errorMessage: buildOpenErrorMessage(path, error) };
    }
}

/**
 * Save settings to the sidecar of a data file.
 *
 * @param dataPath - Path of the data file.
 * @param rootShape - Settings to save.
 * @param sidecar - What was last found beside the data file. An unreadable sidecar is replaced.
 * @param isOverwriting - Whether to replace a sidecar that another program wrote since then.
 * @returns Sidecar as it is on disk now.
 * @throws FileError when the sidecar cannot be written, or another program wrote it.
 */
export async function writeSidecar(
    dataPath: string,
    rootShape: Shape,
    sidecar: Sidecar,
    isOverwriting: boolean,
): Promise<ReadSidecar> {
    const path = buildSidecarPath(dataPath);
    const text = writeSchema(rootShape);
    if (sidecar.kind === "missing" && !isOverwriting && (await isOnDisk(path))) {
        throw new FileError("changedOnDisk");
    }
    if (sidecar.kind !== "read") {
        const stamp = await writeTextFile(path, text, "utf8", null);
        return { kind: "read", rootShape, encoding: "utf8", stamp };
    }

    const { encoding } = sidecar;
    const expectedStamp = isOverwriting ? null : sidecar.stamp;
    try {
        const stamp = await writeTextFile(path, text, encoding, expectedStamp);
        return { kind: "read", rootShape, encoding, stamp };
    } catch (error) {
        if (!(error instanceof FileError) || error.kind !== "notFound") {
            throw error;
        }
        const stamp = await writeTextFile(path, text, encoding, null); // deleted by another program
        return { kind: "read", rootShape, encoding, stamp };
    }
}

async function isOnDisk(path: string): Promise<boolean> {
    try {
        await readStamp(path);
        return true;
    } catch (error) {
        if (error instanceof FileError && error.kind === "notFound") {
            return false;
        }
        throw error;
    }
}
