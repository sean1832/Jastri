<script lang="ts">
    import { onMount } from "svelte";
    import QuestionDialog from "./lib/controls/QuestionDialog.svelte";
    import type { Choice, Question } from "./lib/controls/QuestionDialog.svelte";
    import { chooseOpenPath, chooseSavePath } from "./lib/disk/file-dialog";
    import { followFileDrop } from "./lib/disk/file-drop";
    import { addRecentFile, readRecentFiles, writeRecentFiles } from "./lib/disk/recent-files";
    import type { RecentFile } from "./lib/disk/recent-files";
    import { FileError } from "./lib/disk/text-file";
    import { guardWindowClose } from "./lib/disk/window-close";
    import EditorScreen from "./lib/window/EditorScreen.svelte";
    import { buildOpenErrorMessage, buildSaveErrorMessage, buildSidecarErrorMessage } from "./lib/window/file-errors";
    import { findFileCommand } from "./lib/window/file-shortcuts";
    import { buildNewFile, readOpenFile } from "./lib/window/open-file.svelte";
    import type { OpenFile } from "./lib/window/open-file.svelte";
    import { splitPath } from "./lib/window/path-parts";
    import { startTimer, stopAfterPaint } from "./lib/window/profile";
    import { buildSidecarPath } from "./lib/window/sidecar";
    import StartScreen from "./lib/window/StartScreen.svelte";

    let openFile = $state.raw<OpenFile | null>(null);
    let recentFiles = $state.raw<readonly RecentFile[]>([]);
    let isFileOver = $state(false);
    let errorMessage = $state("");
    let question = $state.raw<Question | null>(null);

    onMount(() => {
        void loadRecentFiles();
        const stopFileDrop = followFileDrop({
            onHover: (isOver) => {
                isFileOver = isOver;
            },
            onDrop: (paths) => {
                void openPath(paths[0]); // one file at a time in 0.1
            },
        });
        const stopCloseGuard = guardWindowClose(confirmLeave);
        return () => {
            void stopFileDrop();
            void stopCloseGuard();
        };
    });

    async function loadRecentFiles(): Promise<void> {
        recentFiles = await readRecentFiles();
    }

    // ============ open ============

    async function openNewFile(): Promise<void> {
        if (!(await confirmLeave())) {
            return;
        }
        errorMessage = "";
        openFile = buildNewFile();
    }

    async function chooseFile(): Promise<void> {
        const path = await chooseOpenPath();
        if (path !== null) {
            await openPath(path);
        }
    }

    async function openPath(path: string): Promise<void> {
        if (!(await confirmLeave())) {
            return;
        }
        errorMessage = "";
        try {
            openFile = await readOpenFile(path);
            if (import.meta.env.MODE !== "production") {
                stopAfterPaint(startTimer("draw form"));
            }
        } catch (error) {
            errorMessage = buildOpenErrorMessage(path, error);
            return;
        }
        await rememberPath(path);
    }

    async function reloadFile(file: OpenFile): Promise<void> {
        errorMessage = "";
        try {
            await file.reload();
        } catch (error) {
            errorMessage = buildOpenErrorMessage(file.place?.path ?? file.name, error);
        }
    }

    async function closeFile(): Promise<void> {
        if (!(await confirmLeave())) {
            return;
        }
        errorMessage = "";
        openFile = null;
    }

    /** Whether the open file may go. Asks first when that would lose changes. */
    async function confirmLeave(): Promise<boolean> {
        if (question !== null) {
            return false; // one question at a time
        }
        const file = openFile;
        if (file === null || !file.isUnsaved) {
            return true;
        }
        const answer = await ask({
            title: `Save the changes to ${file.name}?`,
            text: "Your changes are lost if you discard them.",
            choices: [
                { label: "Discard changes", answer: "discard", variant: "destructive" },
                { label: "Save", answer: "save", variant: "primary" },
            ],
        });
        switch (answer) {
            case "discard":
                return true;
            case "save":
                await saveFile(file);
                return !file.isUnsaved; // still unsaved when the save failed or was canceled
            default:
                return false;
        }
    }

    function ask(content: Omit<Question, "onAnswer">): Promise<string | null> {
        return new Promise((resolve) => {
            question = {
                ...content,
                onAnswer: (answer) => {
                    question = null;
                    resolve(answer);
                },
            };
        });
    }

    // ============ save ============

    async function saveFile(file: OpenFile): Promise<void> {
        if (file.isSaving) {
            return;
        }
        if (file.place === null) {
            await saveFileAs(file);
            return;
        }
        const { path } = file.place;
        errorMessage = "";
        if (!(await confirmSidecar(file, path))) {
            return;
        }
        if (await saveData(file, path)) {
            await saveSidecar(file, path);
        }
    }

    /** Whether the save may go on. Asks once what to do with the settings, when there are any to keep. */
    async function confirmSidecar(file: OpenFile, path: string): Promise<boolean> {
        if (!file.isSidecarUnsaved || file.sidecarChoice !== "ask") {
            return true;
        }
        const { name } = splitPath(buildSidecarPath(path));
        const isReplacing = file.sidecar.kind === "unreadable" && path === file.place?.path;
        let title = `Save field types in ${name}?`;
        let saveChoice: Choice = { label: "Save", answer: "save", variant: "primary" };
        if (isReplacing) {
            title = `Replace ${name}?`; // a notice says why it was not loaded
            saveChoice = { label: "Replace", answer: "save", variant: "destructive" };
        }
        const answer = await ask({
            title,
            choices: [{ label: "Don't save", answer: "skip", variant: "secondary" }, saveChoice],
        });
        switch (answer) {
            case "save":
            case "skip":
                file.sidecarChoice = answer;
                return true;
            default:
                return false;
        }
    }

    /** Whether the data is on disk. */
    async function saveData(file: OpenFile, path: string): Promise<boolean> {
        try {
            await file.save();
            return true;
        } catch (error) {
            if (error instanceof FileError && error.kind === "changedOnDisk") {
                return askToOverwrite(file, path);
            }
            errorMessage = buildSaveErrorMessage(path, error);
            return false;
        }
    }

    async function askToOverwrite(file: OpenFile, path: string): Promise<boolean> {
        const answer = await ask({
            title: `Overwrite ${file.name}?`,
            text: "Another program changed this file after you opened it. Saving replaces those changes.",
            choices: [{ label: "Overwrite", answer: "overwrite", variant: "destructive" }],
        });
        if (answer === "overwrite") {
            return writeFile(file, path);
        }
        await file.checkDisk(); // offers to reload
        return false;
    }

    async function saveSidecar(file: OpenFile, path: string): Promise<void> {
        try {
            await file.saveSidecar();
        } catch (error) {
            if (error instanceof FileError && error.kind === "changedOnDisk") {
                await askToOverwriteSidecar(file, path);
                return;
            }
            errorMessage = buildSidecarErrorMessage(buildSidecarPath(path), error);
        }
    }

    async function askToOverwriteSidecar(file: OpenFile, path: string): Promise<void> {
        const answer = await ask({
            title: `Overwrite ${file.sidecarName}?`,
            text: "It holds other field types. Saving replaces them.",
            choices: [{ label: "Overwrite", answer: "overwrite", variant: "destructive" }],
        });
        if (answer !== "overwrite") {
            await file.checkDisk(); // offers to reload
            return;
        }
        try {
            await file.saveSidecar(true);
        } catch (error) {
            errorMessage = buildSidecarErrorMessage(buildSidecarPath(path), error);
        }
    }

    async function saveFileAs(file: OpenFile): Promise<void> {
        if (file.isSaving) {
            return;
        }
        const path = await chooseSavePath(file.place?.path ?? "Untitled.json");
        if (path === null || !(await confirmSidecar(file, path))) {
            return;
        }
        if (!(await writeFile(file, path))) {
            return;
        }
        if (file.sidecarChange === "changed") {
            await askToOverwriteSidecar(file, path); // left by the file that was replaced
            return;
        }
        await saveSidecar(file, path);
    }

    /** Whether the data is on disk. */
    async function writeFile(file: OpenFile, path: string): Promise<boolean> {
        errorMessage = "";
        try {
            await file.saveAs(path);
        } catch (error) {
            errorMessage = buildSaveErrorMessage(path, error);
            return false;
        }
        await rememberPath(path);
        return true;
    }

    function runShortcut(event: KeyboardEvent): void {
        const command = findFileCommand(event);
        if (command === null) {
            return;
        }
        event.preventDefault(); // the web view has its own, such as saving the page
        const isHeld = event.repeat && command !== "undo" && command !== "redo";
        const isAsking = document.querySelector("[role=alertdialog]") !== null; // the form asks questions too
        if (isAsking || isHeld) {
            return;
        }
        switch (command) {
            case "new":
                void openNewFile();
                break;
            case "open":
                void chooseFile();
                break;
            case "save":
                if (openFile !== null) {
                    void saveFile(openFile);
                }
                break;
            case "saveAs":
                if (openFile !== null) {
                    void saveFileAs(openFile);
                }
                break;
            case "undo":
                openFile?.undo();
                break;
            case "redo":
                openFile?.redo();
                break;
            default:
                command satisfies never;
        }
    }

    // ============ recent files ============

    async function rememberPath(path: string): Promise<void> {
        const storedFiles = await readRecentFiles(); // the list on screen may still be loading
        await storeRecentFiles(addRecentFile(storedFiles, path, new Date()));
    }

    async function forgetPath(path: string): Promise<void> {
        const storedFiles = await readRecentFiles();
        await storeRecentFiles(storedFiles.filter((file) => file.path !== path));
    }

    async function storeRecentFiles(files: readonly RecentFile[]): Promise<void> {
        recentFiles = files;
        try {
            await writeRecentFiles(files);
        } catch {
            // an outdated list is not worth a message
        }
    }
</script>

<svelte:window onkeydown={runShortcut} />

<div class="h-screen overflow-auto">
    {#if openFile === null}
        <StartScreen
            {recentFiles}
            {isFileOver}
            {errorMessage}
            onNew={openNewFile}
            onChoose={chooseFile}
            onOpen={openPath}
            onForget={forgetPath}
        />
    {:else}
        <EditorScreen
            file={openFile}
            {errorMessage}
            onLeave={closeFile}
            onSave={saveFile}
            onSaveAs={saveFileAs}
            onReload={reloadFile}
            onReloadSidecar={(file) => file.reloadSidecar()}
        />
    {/if}
</div>

<QuestionDialog {question} />
