import { readTextFile } from "../disk/text-file";
import type { Encoding, Stamp } from "../disk/text-file";
import { buildHistory } from "../document/history";
import type { History } from "../document/history";
import { readJson } from "../document/json";
import type { JsonFile } from "../document/json";
import { splitPath } from "./path-parts";

/** Where a file is on disk, and what is needed to save it there again. */
export interface DiskPlace {
    readonly path: string;
    readonly encoding: Encoding;
    readonly stamp: Stamp;
}

/** The file on screen, with its undo history. */
export class OpenFile {
    private readonly history: History<JsonFile>;
    /** Null until the first save of a new file. */
    readonly place: DiskPlace | null;

    /**
     * @param json - Content to start from.
     * @param place - Where the file is on disk. Null for a new file.
     */
    constructor(json: JsonFile, place: DiskPlace | null) {
        this.history = $state.raw(buildHistory(json));
        this.place = $state.raw(place);
    }

    /** Content with every edit so far. */
    get json(): JsonFile {
        return this.history.present;
    }

    /** Name to show on screen. */
    get name(): string {
        if (this.place === null) {
            return "Untitled";
        }
        return splitPath(this.place.path).name;
    }
}

/**
 * New file that holds an empty group.
 *
 * @returns File with no place on disk.
 */
export function buildNewFile(): OpenFile {
    return new OpenFile(readJson("{}\n"), null);
}

/**
 * File from disk, ready to edit.
 *
 * @param path - File to open.
 * @returns Open file.
 * @throws FileError when the file cannot be read.
 * @throws JsonError when its text is not JSON.
 */
export async function readOpenFile(path: string): Promise<OpenFile> {
    const { text, encoding, stamp } = await readTextFile(path);
    return new OpenFile(readJson(text), { path, encoding, stamp });
}
