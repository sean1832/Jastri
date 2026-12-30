import { SvelteSet } from "svelte/reactivity";
import { FileError, readTextFile, writeTextFile } from "../disk/text-file";
import type { Encoding, Stamp } from "../disk/text-file";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { buildHistory, recordEdit, redo, undo } from "../document/history";
import type { History } from "../document/history";
import { readJson, writeJson } from "../document/json";
import type { JsonFile } from "../document/json";
import { buildSavedSchema, resolveSavedSchema } from "../document/saved-schema";
import { isEmptySchema, writeSchema } from "../document/schema";
import { findProblems } from "../document/problems";
import type { ProblemList } from "../document/problems";
import type { JsonValue } from "../document/value";
import { findOutsideChange } from "./outside-change";
import type { OutsideChange } from "./outside-change";
import { splitPath } from "./path-parts";
import { startTimer } from "./profile";
import { buildSidecarPath, findSidecarChange, readSidecar, writeSidecar } from "./sidecar";
import type { Sidecar } from "./sidecar";

const OPEN_ENTRIES_MAX = 50;

/** Where a file is on disk, and what is needed to save it there again. */
export interface DiskPlace {
    readonly path: string;
    readonly encoding: Encoding;
    readonly stamp: Stamp;
}

/** What a tab shows of its file: the form, the JSON as text, or both side by side. */
export type FileView = "form" | "both" | "json";

/** Whether the settings go into a sidecar. Asked on the first save that has settings to keep. */
export type SidecarChoice = "ask" | "save" | "skip";

/** What the user left on a page of a file. */
interface PageView {
    readonly selectedId: number | null;
    readonly scrollTop: number;
}

/** An open file, with its undo history and what its tab shows. */
export class OpenFile {
    private history: History<JastriDocument>;
    private savedRoot: JsonValue; // in the data file
    private savedSettings: JastriDocument; // in the sidecar, when there is one. Its values are what the hashes stand for
    /** Null until the first save of a new file. */
    place: DiskPlace | null;
    /** What is beside the file since the last open, reload, or save. */
    sidecar: Sidecar;
    /** Null when the sidecar on disk is as Jastri left it. A sidecar that Save As found counts as changed. */
    sidecarChange: OutsideChange | null = $state(null);
    /** Lasts until the file closes. */
    sidecarChoice: SidecarChoice = $state("ask");
    /** Null when the file on disk is as Jastri left it. */
    outsideChange: OutsideChange | null = $state(null);
    /** Why the last save or reload did not work. Empty when there is nothing to report. */
    errorMessage = $state("");
    /** Keys of the lists whose items lost settings, as another program changed them. Empty for a list without a key. */
    resetKeys: readonly string[] = $state.raw([]);
    /** Problems when the document was last checked. */
    problemList: ProblemList;
    /** Whether a save is running. */
    isSaving = $state(false);
    /** What the tab shows. Lasts until the file closes. */
    view: FileView = $state("form");
    /** Offset in the text of the first line on screen in the JSON. */
    jsonTopOffset = 0;
    /** Ids of the groups and lists that are open on screen. */
    readonly openIds = new SvelteSet<number>();
    /** Id of the value in the selected row. Null when no row is selected. */
    selectedId: number | null = $state(null);
    /** Distance the page is scrolled down, in pixels. */
    scrollTop = 0;
    /** Key of the template on screen. Null for the data. */
    templateKey: string | null = $state(null);
    private readonly pageViews = new Map<string | null, PageView>(); // by template key, null for the data

    /**
     * @param json - Content to start from.
     * @param place - Where the file is on disk. Null for a new file.
     * @param sidecar - What was found beside the file. Missing by default.
     * @param newName - Name on screen until the first save. Not used for a file from disk.
     */
    constructor(
        json: JsonFile,
        place: DiskPlace | null,
        sidecar: Sidecar = { kind: "missing" },
        private readonly newName = "Untitled",
    ) {
        const document = this.resolveDocument(json, sidecar);
        this.history = $state.raw(buildHistory(document));
        this.savedRoot = $state.raw(document.root);
        this.savedSettings = $state.raw(document);
        this.place = $state.raw(place);
        this.sidecar = $state.raw(sidecar);
        if (sidecar.kind === "read") {
            this.sidecarChoice = "save";
        }
        this.problemList = $state.raw({ content: document, problems: findProblems(document) });
        this.openTopRows(document.root);
    }

    /** Content with every edit so far. */
    get document(): JastriDocument {
        return this.history.present;
    }

    /** Name to show on screen. */
    get name(): string {
        if (this.place === null) {
            return this.newName;
        }
        return splitPath(this.place.path).name;
    }

    /** Name of the sidecar to show on screen, whether it exists or not. */
    get sidecarName(): string {
        return splitPath(buildSidecarPath(this.place?.path ?? this.name)).name;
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
        const { root, schema } = this.document;
        if (this.sidecar.kind === "read" && this.sidecarChange !== "missing") {
            const isHashOld = schema.itemShapes.size > 0 && root !== this.savedSettings.root;
            return schema !== this.savedSettings.schema || isHashOld;
        }
        return !isEmptySchema(schema);
    }

    /** Whether there is an edit to undo. */
    get canUndo(): boolean {
        return this.history.past.length > 0;
    }

    /** Whether there is an undone edit to redo. */
    get canRedo(): boolean {
        return this.history.future.length > 0;
    }

    /** Whether keys, types, settings, and templates are kept from changes. */
    get isLocked(): boolean {
        return this.document.schema.isLocked;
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
        this.setHistory(recordEdit(this.history, document, visit));
    }

    /** Look for problems again. An edit does not, as that is slow for a large file. */
    checkProblems(): void {
        const { document } = this;
        const stop = import.meta.env.MODE !== "production" ? startTimer("find problems") : null;
        this.problemList = { content: document, problems: findProblems(document) };
        stop?.();
    }

    /** Take back the last edit. Does nothing when there is none. */
    undo(): void {
        this.setHistory(undo(this.history));
    }

    /** Bring back the last undone edit. Does nothing when there is none. */
    redo(): void {
        this.setHistory(redo(this.history));
    }

    /** Bring the form on screen, beside the JSON when that is shown. */
    showForm(): void {
        if (this.view === "json") {
            this.view = "both";
        }
    }

    /**
     * Show a template or the data, as the user left it. Does nothing when it is on screen already, and for a template
     * while the structure is locked.
     *
     * @param key - Key of the template. Null for the data.
     */
    showTemplate(key: string | null): void {
        if (key === this.templateKey || (this.isLocked && key !== null)) {
            return;
        }
        this.pageViews.set(this.templateKey, { selectedId: this.selectedId, scrollTop: this.scrollTop });
        const view = this.pageViews.get(key);
        const template = this.document.schema.templates.find((other) => other.key === key);
        if (view === undefined && template !== undefined) {
            this.openTopRows(template.value);
        }
        this.templateKey = key;
        this.selectedId = view?.selectedId ?? null;
        this.scrollTop = view?.scrollTop ?? 0;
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
     * @param isOverwriting - Whether to replace any sidecar at the place, even when there are no settings to save.
     * @throws FileError when the sidecar cannot be written, or another program wrote it.
     */
    async saveSidecar(isOverwriting = false): Promise<void> {
        if (this.place === null || (!this.isSidecarUnsaved && !isOverwriting)) {
            return;
        }
        const document = this.document; // later edits stay unsaved
        this.isSaving = true;
        try {
            const stop = import.meta.env.MODE !== "production" ? startTimer("hash items") : null;
            const schema = buildSavedSchema(document);
            stop?.();
            this.sidecar = await writeSidecar(this.place.path, schema, this.sidecar, isOverwriting);
            this.savedSettings = document;
            this.sidecarChange = null;
            this.resetKeys = [];
            this.sidecarChoice = "save";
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
        const document = this.resolveDocument(readJson(text), sidecar, this.document);
        this.setHistory(recordEdit(this.history, document));
        this.savedRoot = document.root;
        this.place = { path, encoding, stamp };
        this.takeSidecar(sidecar);
        this.outsideChange = null;
        this.selectedId = null; // values read again have new ids
        this.pageViews.clear();
        this.openTopRows(document.root);
    }

    /** Take the settings from the sidecar. The data stays, and so do the settings when it cannot be read. */
    async reloadSidecar(): Promise<void> {
        const place = this.place;
        if (place === null) {
            return;
        }
        const sidecar = await readSidecar(place.path);
        if (place !== this.place || this.isSaving) {
            return; // saved meanwhile
        }
        if (sidecar.kind === "read") {
            this.setHistory(recordEdit(this.history, this.resolveDocument(this.document, sidecar)));
        }
        this.takeSidecar(sidecar);
    }

    /** Look for changes that another program made on disk. */
    async checkDisk(): Promise<void> {
        const place = this.place;
        if (place === null || this.isSaving) {
            return;
        }
        const sidecar = this.sidecar;
        const [outsideChange, sidecarChange] = await Promise.all([
            findOutsideChange(place.path, place.stamp),
            findSidecarChange(place.path, sidecar),
        ]);
        if (place !== this.place || sidecar !== this.sidecar || this.isSaving) {
            return; // saved or reloaded meanwhile, the answer is about the old files
        }
        this.outsideChange = outsideChange;
        if (sidecar.kind === "unreadable" && sidecarChange === "missing") {
            this.takeSidecar({ kind: "missing" }); // nothing left to complain about
            return;
        }
        this.sidecarChange = sidecarChange;
    }

    private setHistory(history: History<JastriDocument>): void {
        this.history = history;
        const isGone = this.document.schema.templates.every(({ key }) => key !== this.templateKey);
        if (isGone || this.isLocked) {
            this.showTemplate(null); // a page of a template is only for changing it
        }
    }

    private get isDataUnsaved(): boolean {
        return this.document.root !== this.savedRoot;
    }

    // document with the settings of the sidecar, or else with those of the old document
    private resolveDocument(json: JsonFile, sidecar: Sidecar, oldDocument?: JastriDocument): JastriDocument {
        const stop = import.meta.env.MODE !== "production" ? startTimer("match items") : null;
        const schema = sidecar.kind === "read" ? sidecar.schema : oldDocument && buildSavedSchema(oldDocument);
        const resolved = schema && resolveSavedSchema(json.root, schema);
        stop?.();
        this.resetKeys = resolved?.resetKeys ?? [];
        return buildDocument(json, resolved?.schema);
    }

    private takeSidecar(sidecar: Sidecar, document = this.document): void {
        this.sidecar = sidecar;
        this.sidecarChange = null;
        switch (sidecar.kind) {
            case "read":
                this.savedSettings = document;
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

    // Save As may replace a file that has a sidecar of its own
    private meetSidecar(sidecar: Sidecar, document: JastriDocument): void {
        const isSame =
            sidecar.kind === "read" && writeSchema(sidecar.schema) === writeSchema(buildSavedSchema(document));
        if (isSame) {
            this.takeSidecar(sidecar, document);
            return;
        }
        this.takeSidecar({ kind: "missing" }); // the one of the old file stays with the old file
        if (sidecar.kind !== "missing") {
            this.sidecarChange = "changed";
        }
    }

    // the first look shows the values of a small file, without a wall of rows for a large one
    private openTopRows(root: JsonValue): void {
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
                this.meetSidecar(await readSidecar(path), document);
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
 * New file that holds an empty group. Its name has the lowest free number, as in VS Code.
 *
 * @param openNames - Names of the open files.
 * @returns File with no place on disk.
 */
export function buildNewFile(openNames: readonly string[]): OpenFile {
    let number = 1;
    while (openNames.includes(`Untitled-${number}`)) {
        number += 1;
    }
    return new OpenFile(readJson("{}\n"), null, { kind: "missing" }, `Untitled-${number}`);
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
