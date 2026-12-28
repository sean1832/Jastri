import { SvelteSet } from "svelte/reactivity";
import { FileError, readStamp, readTextFile, writeTextFile } from "../disk/text-file";
import type { Encoding, Stamp } from "../disk/text-file";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { buildHistory, recordEdit, redo, undo } from "../document/history";
import type { History } from "../document/history";
import { readJson, writeJson } from "../document/json";
import type { JsonFile } from "../document/json";
import { isEmptyShape } from "../document/shape";
import type { Shape } from "../document/shape";
import type { JsonValue } from "../document/value";
import { splitPath } from "./path-parts";
import { startTimer } from "./profile";
import { readSidecar, writeSidecar } from "./sidecar";
import type { Sidecar } from "./sidecar";

const OPEN_ENTRIES_MAX = 50;

/** Where a file is on disk, and what is needed to save it there again. */
export interface DiskPlace {
    readonly path: string;
    readonly encoding: Encoding;
    readonly stamp: Stamp;
}

/** What another program did to a file since the last read or save. */
export type OutsideChange = "changed" | "missing";

/** Whether the settings go into a sidecar. Asked on the first save that has settings to keep. */
export type SidecarChoice = "ask" | "save" | "skip";

/** The file on screen, with its undo history. */
export class OpenFile {
    private history: History<JastriDocument>;
    private savedRoot: JsonValue; // in the data file
    private savedRootShape: Shape; // in the sidecar, when there is one
    /** Null until the first save of a new file. */
    place: DiskPlace | null;
    /** What is beside the file since the last open, reload, or save. */
    sidecar: Sidecar;
    /** Lasts until the file closes. */
    sidecarChoice: SidecarChoice = $state("ask");
    /** Null when the file on disk is as Jastri left it. */
    outsideChange: OutsideChange | null = $state(null);
    /** Whether a save is running. */
    isSaving = $state(false);
    /** Ids of the groups and lists that are open on screen. */
    readonly openIds = new SvelteSet<number>();
    /** Id of the value in the selected row. Null when no row is selected. */
    selectedId: number | null = $state(null);

    /**
     * @param json - Content to start from.
     * @param place - Where the file is on disk. Null for a new file.
     * @param sidecar - What was found beside the file. Missing by default.
     */
    constructor(json: JsonFile, place: DiskPlace | null, sidecar: Sidecar = { kind: "missing" }) {
        const document = buildDocument(json, findRootShape(sidecar));
        this.history = $state.raw(buildHistory(document));
        this.savedRoot = $state.raw(document.root);
        this.savedRootShape = $state.raw(document.rootShape);
        this.place = $state.raw(place);
        this.sidecar = $state.raw(sidecar);
        if (sidecar.kind === "read") {
            this.sidecarChoice = "save";
        }
        this.openTopRows();
    }

    /** Content with every edit so far. */
    get document(): JastriDocument {
        return this.history.present;
    }

    /** Name to show on screen. */
    get name(): string {
        if (this.place === null) {
            return "Untitled";
        }
        return splitPath(this.place.path).name;
    }

    /** Whether closing the file would lose changes. */
    get isUnsaved(): boolean {
        return this.isDataUnsaved || this.isSidecarUnsaved;
    }

    /** Whether there are settings to save. False once the user chose not to save them. */
    get isSidecarUnsaved(): boolean {
        if (this.sidecarChoice === "skip") {
            return false;
        }
        const { rootShape } = this.document;
        if (this.sidecar.kind === "read") {
            return rootShape !== this.savedRootShape;
        }
        return !isEmptyShape(rootShape);
    }

    /** Whether there is an edit to undo. */
    get canUndo(): boolean {
        return this.history.past.length > 0;
    }

    /** Whether there is an undone edit to redo. */
    get canRedo(): boolean {
        return this.history.future.length > 0;
    }

    /** Whether a save has anything to write. */
    get canSave(): boolean {
        return this.place === null || this.isUnsaved || this.outsideChange !== null;
    }

    /**
     * Record an edit.
     *
     * @param document - Document after the edit.
     * @param visit - Id of the visit. Edits in a row with the same id are one undo step.
     */
    edit(document: JastriDocument, visit?: number): void {
        this.history = recordEdit(this.history, document, visit);
    }

    /** Take back the last edit. Does nothing when there is none. */
    undo(): void {
        this.history = undo(this.history);
    }

    /** Bring back the last undone edit. Does nothing when there is none. */
    redo(): void {
        this.history = redo(this.history);
    }

    /**
     * Save the data to the current place. Does nothing for a new file or data with nothing to save.
     *
     * @throws FileError when the file cannot be written, or another program changed it.
     */
    async save(): Promise<void> {
        if (this.place === null || (!this.isDataUnsaved && this.outsideChange === null)) {
            return;
        }
        const { path, stamp } = this.place;
        try {
            await this.write(path, stamp);
        } catch (error) {
            if (error instanceof FileError && error.kind === "notFound") {
                await this.write(path, null); // deleted by another program, nothing to protect
                return;
            }
            throw error;
        }
    }

    /**
     * Save the data to a path and work on that file from now on. Replaces any file at the path.
     *
     * @param path - File to write.
     * @throws FileError when the file cannot be written.
     */
    async saveAs(path: string): Promise<void> {
        await this.write(path, null);
    }

    /**
     * Save the settings to the sidecar of the current place. Does nothing for a new file or with no settings to save.
     *
     * @param isOverwriting - Whether to replace a sidecar that another program wrote.
     * @throws FileError when the sidecar cannot be written, or another program wrote it.
     */
    async saveSidecar(isOverwriting = false): Promise<void> {
        if (this.place === null || !this.isSidecarUnsaved) {
            return;
        }
        const { rootShape } = this.document; // later edits stay unsaved
        this.isSaving = true;
        try {
            this.sidecar = await writeSidecar(this.place.path, rootShape, this.sidecar, isOverwriting);
            this.savedRootShape = rootShape;
        } finally {
            this.isSaving = false;
        }
    }

    /**
     * Take the content and settings from disk. Without a readable sidecar, the settings stay.
     * Undo brings back what was replaced.
     *
     * @throws FileError when the file cannot be read.
     * @throws JsonError when its text is not JSON.
     */
    async reload(): Promise<void> {
        if (this.place === null) {
            return;
        }
        const { path } = this.place;
        const [{ text, encoding, stamp }, sidecar] = await Promise.all([readTextFile(path), readSidecar(path)]);
        const document = buildDocument(readJson(text), findRootShape(sidecar) ?? this.document.rootShape);
        this.history = recordEdit(this.history, document);
        this.savedRoot = document.root;
        this.place = { path, encoding, stamp };
        this.takeSidecar(sidecar);
        this.outsideChange = null;
        this.selectedId = null; // values read again have new ids
        this.openTopRows();
    }

    /** Look for changes that another program made on disk. */
    async checkDisk(): Promise<void> {
        const place = this.place;
        if (place === null || this.isSaving) {
            return;
        }
        const outsideChange = await findOutsideChange(place);
        if (place !== this.place || this.isSaving) {
            return; // saved or reloaded meanwhile, the answer is about the old file
        }
        this.outsideChange = outsideChange;
    }

    private get isDataUnsaved(): boolean {
        return this.document.root !== this.savedRoot;
    }

    private takeSidecar(sidecar: Sidecar): void {
        this.sidecar = sidecar;
        switch (sidecar.kind) {
            case "read":
                this.savedRootShape = sidecar.rootShape;
                this.sidecarChoice = "save";
                break;
            case "missing":
                break;
            case "unreadable":
                if (this.sidecarChoice === "save") {
                    this.sidecarChoice = "ask"; // before replacing it
                }
                break;
            default:
                sidecar satisfies never;
        }
    }

    // the first look shows the values of a small file, without a wall of rows for a large one
    private openTopRows(): void {
        const { root } = this.document;
        if (root.kind !== "group") {
            return;
        }
        for (const { value } of root.fields) {
            const isShortGroup = value.kind === "group" && value.fields.length <= OPEN_ENTRIES_MAX;
            const isShortList = value.kind === "list" && value.items.length <= OPEN_ENTRIES_MAX;
            if (isShortGroup || isShortList) {
                this.openIds.add(value.id);
            }
        }
    }

    private async write(path: string, expectedStamp: Stamp | null): Promise<void> {
        const document = this.document; // later edits stay unsaved
        const encoding = this.place?.encoding ?? "utf8";
        this.isSaving = true;
        try {
            const stopWritingJson = import.meta.env.MODE !== "production" ? startTimer("write JSON") : null;
            const text = writeJson(document);
            stopWritingJson?.();

            const stopWritingFile = import.meta.env.MODE !== "production" ? startTimer("write file") : null;
            const stamp = await writeTextFile(path, text, encoding, expectedStamp);
            stopWritingFile?.();

            if (path !== this.place?.path) {
                this.sidecar = { kind: "missing" }; // the old one belongs to the old file
            }
            this.place = { path, encoding, stamp };
            this.savedRoot = document.root;
            this.outsideChange = null;
        } finally {
            this.isSaving = false;
        }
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
 * File from disk with the settings of its sidecar, ready to edit.
 *
 * @param path - File to open.
 * @returns Open file.
 * @throws FileError when the file cannot be read.
 * @throws JsonError when its text is not JSON.
 */
export async function readOpenFile(path: string): Promise<OpenFile> {
    const stopReadingFile = import.meta.env.MODE !== "production" ? startTimer("read file") : null;
    const [{ text, encoding, stamp }, sidecar] = await Promise.all([readTextFile(path), readSidecar(path)]);
    stopReadingFile?.();

    const stopReadingJson = import.meta.env.MODE !== "production" ? startTimer("read JSON") : null;
    const json = readJson(text);
    stopReadingJson?.();

    return new OpenFile(json, { path, encoding, stamp }, sidecar);
}

function findRootShape(sidecar: Sidecar): Shape | undefined {
    if (sidecar.kind !== "read") {
        return undefined;
    }
    return sidecar.rootShape;
}

async function findOutsideChange(place: DiskPlace): Promise<OutsideChange | null> {
    try {
        const stamp = await readStamp(place.path);
        const isSame =
            stamp.modifiedMicroseconds === place.stamp.modifiedMicroseconds &&
            stamp.sizeBytes === place.stamp.sizeBytes;
        return isSame ? null : "changed";
    } catch (error) {
        if (error instanceof FileError && error.kind === "notFound") {
            return "missing";
        }
        return null; // cannot tell, a save still checks
    }
}
