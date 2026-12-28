import { FileError, readStamp } from "../disk/text-file";
import type { Stamp } from "../disk/text-file";

/** What another program did to a file since the last read or save. */
export type OutsideChange = "changed" | "missing";

/**
 * Change that another program made to a file.
 *
 * @param path - File to look at.
 * @param lastStamp - Stamp from the last read or save. Null when there was no file, a new one then counts as changed.
 * @returns Change, null for none or when the system does not tell.
 */
export async function findOutsideChange(path: string, lastStamp: Stamp | null): Promise<OutsideChange | null> {
    try {
        const stamp = await readStamp(path);
        const isSame =
            stamp.modifiedMicroseconds === lastStamp?.modifiedMicroseconds && stamp.sizeBytes === lastStamp.sizeBytes;
        return isSame ? null : "changed";
    } catch (error) {
        const isMissing = error instanceof FileError && error.kind === "notFound";
        if (isMissing && lastStamp !== null) {
            return "missing";
        }
        return null; // a save still checks
    }
}
