import { invoke } from "@tauri-apps/api/core";

/** Text encoding of a file, with or without a byte order mark. */
export type Encoding = "utf8" | "utf8WithMark" | "utf16LittleEndian" | "utf16BigEndian";

/** Modified time and size of a file. It differs once another program saves the file. */
export interface Stamp {
    readonly modifiedMicroseconds: number;
    readonly sizeBytes: number;
}

/** Content of a file, with what is needed to save it again. */
export interface TextFile {
    /** Text with no byte order mark. */
    readonly text: string;
    readonly encoding: Encoding;
    readonly stamp: Stamp;
}

/** Reason a file was not read or written. */
export type FileErrorKind = "notFound" | "permissionDenied" | "unsupportedEncoding" | "changedOnDisk" | "other";

/** A file that was not read or written. */
export class FileError extends Error {
    override readonly name = "FileError";

    /**
     * @param kind - Reason to branch on.
     * @param message - Words of the operating system, or the kind when there are none.
     */
    constructor(
        readonly kind: FileErrorKind,
        message: string = kind,
    ) {
        super(message);
    }
}

/**
 * Text, encoding, and stamp of a file.
 *
 * @param path - File to read.
 * @returns Content of the file.
 * @throws FileError when the file cannot be read.
 */
export async function readTextFile(path: string): Promise<TextFile> {
    return callRust<TextFile>("read_text_file", { path });
}

/**
 * Replace the content of a file, or create it with any missing folders.
 *
 * @param path - File to write.
 * @param text - Text with no byte order mark.
 * @param encoding - Encoding to store the text in.
 * @param expectedStamp - Stamp from the last read or write. Null replaces any file at the path.
 * @returns Stamp of the written file.
 * @throws FileError when the file cannot be written, or another program changed it.
 */
export async function writeTextFile(
    path: string,
    text: string,
    encoding: Encoding,
    expectedStamp: Stamp | null,
): Promise<Stamp> {
    return callRust<Stamp>("write_text_file", { path, text, encoding, expectedStamp });
}

/**
 * Stamp of a file as it is on disk now.
 *
 * @param path - File to look at.
 * @returns Stamp of the file.
 * @throws FileError when the file cannot be read.
 */
export async function readStamp(path: string): Promise<Stamp> {
    return callRust<Stamp>("read_stamp", { path });
}

async function callRust<Result>(command: string, values: Record<string, unknown>): Promise<Result> {
    try {
        return await invoke<Result>(command, values);
    } catch (reason) {
        throw buildError(reason);
    }
}

function buildError(reason: unknown): Error {
    if (isFileErrorData(reason)) {
        return new FileError(reason.kind, reason.message);
    }
    return new Error(String(reason)); // Tauri itself refused the call, such as a misspelled command
}

/** FileError as Rust sends it. */
interface FileErrorData {
    readonly kind: FileErrorKind;
    readonly message?: string;
}

function isFileErrorData(reason: unknown): reason is FileErrorData {
    return typeof reason === "object" && reason !== null && "kind" in reason;
}
