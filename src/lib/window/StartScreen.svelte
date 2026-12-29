<script lang="ts">
    import { version } from "../../../package.json";
    import Button from "../controls/Button.svelte";
    import type { RecentFile } from "../disk/recent-files";
    import { formatOpenedTime } from "./opened-time";
    import { splitPath } from "./path-parts";
    import FilePlusIcon from "@lucide/svelte/icons/file-plus";
    import FolderIcon from "@lucide/svelte/icons/folder";
    import XIcon from "@lucide/svelte/icons/x";

    interface Props {
        recentFiles: readonly RecentFile[];
        /** Files are being dragged over the window. */
        isFileOver: boolean;
        /** Why the last file was not opened. Empty when there is nothing to report. */
        errorMessage: string;
        onNew: () => void;
        onChoose: () => void;
        onOpen: (path: string) => void;
        /** Take a file off the recent list. The file itself stays. */
        onForget: (path: string) => void;
    }

    const START_ACTION_LOOK =
        "flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-link hover:bg-accent";

    let { recentFiles, isFileOver, errorMessage, onNew, onChoose, onOpen, onForget }: Props = $props();

    let newFileButton: HTMLButtonElement;

    const rows = $derived(recentFiles.map((file) => ({ ...file, ...splitPath(file.path) })));

    function forgetRow(removeButton: HTMLButtonElement, path: string): void {
        // focused button is about to go, keep the keyboard in the list
        const row = removeButton.closest("li");
        const neighborRow = row?.nextElementSibling ?? row?.previousElementSibling;
        const neighborButton = neighborRow?.querySelector<HTMLButtonElement>("button:last-child");
        const focusTarget = neighborButton ?? newFileButton;
        focusTarget.focus();
        onForget(path);
    }
</script>

<!-- fixed top, removing a row moves nothing above it -->
<main
    class="mx-auto grid min-h-full max-w-[844px] grid-cols-[minmax(0,1fr)_220px] content-start gap-x-16 gap-y-9 px-8 pt-[clamp(32px,15vh,128px)] pb-8"
>
    <header class="col-span-full flex items-center gap-3.5">
        <!-- src-tauri/icons/source/mark-on-light.svg, without its empty margin. 24 x 42px, its edges fall on whole pixels -->
        <svg viewBox="16 4 32 56" class="h-10.5 w-6 shrink-0" aria-hidden="true">
            <path class="fill-logo" d="M16 4 H48 V16 H16 Z" />
            <path class="fill-accent-foreground" d="M36 20 H48 V44 A16 16 0 0 1 16 44 V40 H28 V44 A4 4 0 0 0 36 44 Z" />
        </svg>
        <div>
            <h1 class="text-accent-foreground text-lg">Jastri</h1>
            <p class="text-muted-foreground">Edit JSON files through a form (v{version})</p>
        </div>
    </header>

    {#if errorMessage !== ""}
        <p
            role="alert"
            class="border-destructive bg-destructive/10 col-span-full w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
        >
            {errorMessage}
        </p>
    {/if}

    <section>
        <h2 class="text-accent-foreground mb-2 text-base font-semibold">Recent</h2>
        <!-- row padding hangs outside the column, text lines up with the heading -->
        <ol class="-mx-2.5">
            {#each rows as row (row.path)}
                <li class="group hover:bg-accent focus-within:bg-accent relative rounded-md">
                    <button
                        type="button"
                        class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-px rounded-md px-2.5 py-1.75 text-left"
                        data-tooltip={row.path}
                        onclick={() => onOpen(row.path)}
                    >
                        <span class="text-link truncate">{row.name}</span>
                        <time
                            class="text-muted-foreground row-span-2 self-center text-xs group-focus-within:invisible group-hover:invisible pointer-coarse:invisible"
                            datetime={row.openedAt}
                        >
                            {formatOpenedTime(new Date(row.openedAt), new Date())}
                        </time>
                        <!-- cut at the front, the last folders tell files apart -->
                        <span class="text-muted-foreground truncate text-left text-xs [direction:rtl]">
                            <bdi dir="ltr">{row.folder}</bdi>
                        </span>
                    </button>
                    <!-- takes the place of the time -->
                    <Button
                        variant="ghost"
                        class="absolute inset-y-0 right-2 my-auto w-6.5 p-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                        data-tooltip="Remove from Recent. The file stays on disk."
                        aria-label={`Remove ${row.name} from Recent`}
                        onclick={(event) => forgetRow(event.currentTarget, row.path)}
                    >
                        <XIcon />
                    </Button>
                </li>
            {:else}
                <li class="text-muted-foreground px-2.5 py-1.75 text-xs">Files you open appear here.</li>
            {/each}
        </ol>
    </section>

    <section>
        <h2 class="text-accent-foreground mb-2 text-base font-semibold">Start</h2>
        <ul class="-mx-2.5 mb-2.5">
            <li>
                <button type="button" class={START_ACTION_LOOK} onclick={onChoose}>
                    <FolderIcon class="text-muted-foreground size-4 shrink-0" />Open file...
                </button>
            </li>
            <li>
                <button type="button" class={START_ACTION_LOOK} onclick={onNew} bind:this={newFileButton}>
                    <FilePlusIcon class="text-muted-foreground size-4 shrink-0" />New file
                </button>
            </li>
        </ul>
        <p class={isFileOver ? "text-foreground" : "text-muted-foreground"}>
            Drop a JSON file anywhere in this window.
        </p>
    </section>

    {#if isFileOver}
        <div class="border-ring pointer-events-none fixed inset-2 rounded-lg border-2 border-dashed"></div>
    {/if}
</main>
