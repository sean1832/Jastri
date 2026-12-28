<script lang="ts">
    import Redo2Icon from "@lucide/svelte/icons/redo-2";
    import Undo2Icon from "@lucide/svelte/icons/undo-2";
    import Button from "../controls/Button.svelte";
    import { SHORTCUT_KEY } from "./file-shortcuts";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        /** Receives null for the start screen. */
        onShow: (file: OpenFile | null) => void;
        onSave: (file: OpenFile) => void;
        onSaveAs: (file: OpenFile) => void;
    }

    let { files, shownFile, onShow, onSave, onSaveAs }: Props = $props();
</script>

<header class="bg-sidebar border-sidebar-border flex h-10 shrink-0 items-center gap-1.5 border-b px-2">
    <Button
        variant="ghost"
        class="px-1.5 text-sm font-semibold"
        title="Open another file"
        aria-current={shownFile === null ? "page" : undefined}
        onclick={() => onShow(null)}
    >
        <span
            class="bg-primary text-primary-foreground grid size-4.5 place-items-center rounded-sm text-xs"
            aria-hidden="true"
        >
            J
        </span>
        Jastri
    </Button>

    <nav class="flex min-w-0 flex-1 self-stretch" aria-label="Open files">
        {#each files as file (file)}
            <!-- the tab on screen covers the bar line and joins the page below -->
            <button
                type="button"
                class="group border-sidebar-border text-muted-foreground hover:bg-background aria-[current]:bg-background aria-[current]:text-accent-foreground flex min-w-0 cursor-pointer items-center gap-1.5 border-r pr-2 pl-3.5 first:border-l focus-visible:-outline-offset-1 aria-[current]:-mb-px aria-[current]:shadow-[inset_0_1px_var(--color-primary)]"
                title={file.place?.path}
                aria-current={file === shownFile ? "page" : undefined}
                onclick={() => onShow(file)}
            >
                <span class="truncate">{file.name}</span>
                <!-- always there, so the tabs do not move when a file changes -->
                <span class="grid size-4 shrink-0 place-items-center">
                    {#if file.isUnsaved}
                        <span
                            class="size-2 rounded-full bg-current"
                            role="img"
                            aria-label="Unsaved changes"
                            title="Unsaved changes"
                        ></span>
                    {/if}
                </span>
            </button>
        {/each}
    </nav>

    {#if shownFile !== null}
        <Button
            variant="ghost"
            class="w-6.5 p-0"
            title={`Undo (${SHORTCUT_KEY}+Z)`}
            aria-label="Undo"
            disabled={!shownFile.canUndo}
            onclick={() => shownFile.undo()}
        >
            <Undo2Icon />
        </Button>
        <Button
            variant="ghost"
            class="w-6.5 p-0"
            title={`Redo (${SHORTCUT_KEY}+Y)`}
            aria-label="Redo"
            disabled={!shownFile.canRedo}
            onclick={() => shownFile.redo()}
        >
            <Redo2Icon />
        </Button>
        <Button
            variant="ghost"
            title={`Save as another file (${SHORTCUT_KEY}+Shift+S)`}
            onclick={() => onSaveAs(shownFile)}
        >
            Save as...
        </Button>
        <Button
            variant="primary"
            title={`Save (${SHORTCUT_KEY}+S)`}
            disabled={!shownFile.canSave}
            onclick={() => onSave(shownFile)}
        >
            Save
        </Button>
    {/if}
</header>
