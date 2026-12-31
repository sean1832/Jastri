import type { OpenFile } from "./open-file.svelte";
import { isSamePath } from "./path-parts";

/** Way to another tab: by last use, or by place in the bar. */
export type TabMove = "olderTab" | "newerTab" | "leftTab" | "rightTab";

/** The open files, and which of them is on screen. */
export class Tabs {
    private openFiles: readonly OpenFile[] = $state.raw([]);
    private fileOnScreen: OpenFile | null = $state.raw(null);
    private lastUsedFiles: readonly OpenFile[] = []; // latest last

    /** Open files, left to right. */
    get files(): readonly OpenFile[] {
        return this.openFiles;
    }

    /** File on screen. Null while the start screen shows. */
    get shownFile(): OpenFile | null {
        return this.fileOnScreen;
    }

    /**
     * Put a file on screen in a new tab, right of the current one. A file that is already open keeps its tab instead.
     *
     * @param file - File to add.
     */
    add(file: OpenFile): void {
        const sameFile = file.place === null ? undefined : this.findFile(file.place.path);
        if (sameFile !== undefined) {
            this.show(sameFile);
            return;
        }
        let index = this.openFiles.length;
        if (this.fileOnScreen !== null) {
            index = this.openFiles.indexOf(this.fileOnScreen) + 1; // as in VS Code
        }
        this.openFiles = [...this.openFiles.slice(0, index), file, ...this.openFiles.slice(index)];
        this.show(file);
    }

    /**
     * Put an open file or the start screen on screen.
     *
     * @param file - Open file. Null for the start screen, the tabs then stay.
     */
    show(file: OpenFile | null): void {
        this.fileOnScreen = file;
        if (file !== null) {
            this.lastUsedFiles = [...this.lastUsedFiles.filter((usedFile) => usedFile !== file), file];
        }
    }

    /**
     * Put another open file on screen. The order of last use stays until `show`, so repeated moves reach older tabs.
     *
     * @param move - Way to the other tab. Goes round at both ends.
     */
    move(move: TabMove): void {
        const isByUse = move === "olderTab" || move === "newerTab";
        const files = isByUse ? this.lastUsedFiles : this.openFiles;
        const isBack = move === "olderTab" || move === "leftTab";
        const step = isBack ? -1 : 1;
        if (this.fileOnScreen === null) {
            this.fileOnScreen = files.at(isBack ? -1 : 0) ?? null; // from the start screen
        } else {
            const index = files.indexOf(this.fileOnScreen) + step;
            this.fileOnScreen = files.at(index % files.length) ?? null; // -1 is the last one
        }
        if (!isByUse) {
            this.show(this.fileOnScreen);
        }
    }

    /**
     * Put the tab of a file in another place. The file on screen and the order of last use stay.
     *
     * @param file - Open file.
     * @param index - Index of the tab afterwards, from the left.
     */
    reorder(file: OpenFile, index: number): void {
        const otherFiles = this.openFiles.filter((openFile) => openFile !== file);
        this.openFiles = [...otherFiles.slice(0, index), file, ...otherFiles.slice(index)];
    }

    /**
     * Move the tab on screen by one place. It stays at either end, and nothing moves on the start screen.
     *
     * @param step - 1 for right, -1 for left.
     */
    reorderShown(step: 1 | -1): void {
        if (this.fileOnScreen === null) {
            return;
        }
        const index = this.openFiles.indexOf(this.fileOnScreen) + step;
        if (index >= 0 && index < this.openFiles.length) {
            this.reorder(this.fileOnScreen, index);
        }
    }

    /**
     * Take a file and its tab away, with any unsaved changes. The tab used before it then shows, as in VS Code.
     *
     * @param file - Open file.
     */
    remove(file: OpenFile): void {
        this.openFiles = this.openFiles.filter((openFile) => openFile !== file);
        this.lastUsedFiles = this.lastUsedFiles.filter((usedFile) => usedFile !== file);
        if (file === this.fileOnScreen) {
            this.fileOnScreen = this.lastUsedFiles.at(-1) ?? null;
        }
    }

    /**
     * Open file at a path.
     *
     * @param path - Path to look for.
     * @returns Open file, undefined when no tab holds the path.
     */
    findFile(path: string): OpenFile | undefined {
        return this.openFiles.find(({ place }) => place !== null && isSamePath(place.path, path));
    }
}
