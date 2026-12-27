<script lang="ts">
    import { onMount } from "svelte";
    import Button from "./lib/controls/Button.svelte";
    import { chooseOpenPath } from "./lib/disk/file-dialog";
    import { followFileDrop } from "./lib/disk/file-drop";
    import { addRecentFile, readRecentFiles, writeRecentFiles } from "./lib/disk/recent-files";
    import type { RecentFile } from "./lib/disk/recent-files";
    import { writeJson } from "./lib/document/json";
    import { buildOpenErrorMessage } from "./lib/window/open-error";
    import { buildNewFile, readOpenFile } from "./lib/window/open-file.svelte";
    import type { OpenFile } from "./lib/window/open-file.svelte";
    import StartScreen from "./lib/window/StartScreen.svelte";

    let openFile = $state.raw<OpenFile | null>(null);
    let recentFiles = $state.raw<readonly RecentFile[]>([]);
    let isFileOver = $state(false);
    let errorMessage = $state("");

    onMount(() => {
        void loadRecentFiles();
        return followFileDrop({
            onHover: (isOver) => {
                isFileOver = isOver;
            },
            onDrop: (paths) => {
                void openPath(paths[0]); // one file at a time in 0.1
            },
        });
    });

    async function loadRecentFiles(): Promise<void> {
        recentFiles = await readRecentFiles();
    }

    function openNewFile(): void {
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
        errorMessage = "";
        try {
            openFile = await readOpenFile(path);
        } catch (error) {
            errorMessage = buildOpenErrorMessage(path, error);
            return;
        }
        await rememberPath(path);
    }

    async function rememberPath(path: string): Promise<void> {
        const storedFiles = await readRecentFiles(); // the list on screen may still be loading
        recentFiles = addRecentFile(storedFiles, path, new Date());
        try {
            await writeRecentFiles(recentFiles);
        } catch {
            // the file is open, a lost list entry is not worth a message
        }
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

<div class="flex h-screen flex-col">
    {#if openFile === null}
        <div class="flex-1 overflow-auto">
            <StartScreen
                {recentFiles}
                {isFileOver}
                {errorMessage}
                onNew={openNewFile}
                onChoose={chooseFile}
                onOpen={openPath}
                onForget={forgetPath}
            />
        </div>
    {:else}
        <header class="bg-sidebar flex items-center justify-between border-b px-4 py-2">
            <h1 class="font-semibold">{openFile.name}</h1>
            <Button onclick={() => (openFile = null)}>Close</Button>
        </header>
        {#if errorMessage !== ""}
            <p role="alert" class="text-destructive border-b px-4 py-2 wrap-break-word">{errorMessage}</p>
        {/if}
        <pre class="flex-1 overflow-auto p-4 font-mono">{writeJson(openFile.json)}</pre>
    {/if}
</div>
