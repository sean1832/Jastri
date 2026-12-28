import type { OpenFile } from "./open-file.svelte";
import { isSamePath } from "./path-parts";

/** The open files, and which of them is on screen. */
export class Tabs {
    private openFiles: readonly OpenFile[] = $state.raw([]);
    private fileOnScreen: OpenFile | null = $state.raw(null);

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
            this.fileOnScreen = sameFile;
            return;
        }
        let index = this.openFiles.length;
        if (this.fileOnScreen !== null) {
            index = this.openFiles.indexOf(this.fileOnScreen) + 1; // as in VS Code
        }
        this.openFiles = [...this.openFiles.slice(0, index), file, ...this.openFiles.slice(index)];
        this.fileOnScreen = file;
    }

    /**
     * Put an open file or the start screen on screen.
     *
     * @param file - Open file. Null for the start screen, the tabs then stay.
     */
    show(file: OpenFile | null): void {
        this.fileOnScreen = file;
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
