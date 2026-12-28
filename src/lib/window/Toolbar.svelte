<script lang="ts">
    import Redo2Icon from "@lucide/svelte/icons/redo-2";
    import Undo2Icon from "@lucide/svelte/icons/undo-2";
    import Button from "../controls/Button.svelte";
    import { SHORTCUT_KEY } from "./file-shortcuts";
    import type { OpenFile } from "./open-file.svelte";
    import { findFolderHint } from "./path-parts";
    import Tab from "./Tab.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        /** Receives null for the start screen. */
        onShow: (file: OpenFile | null) => void;
        /** Close a tab. Not yet confirmed when the file is unsaved. */
        onClose: (file: OpenFile) => void;
        onSave: (file: OpenFile) => void;
        onSaveAs: (file: OpenFile) => void;
    }

    let { files, shownFile, onShow, onClose, onSave, onSaveAs }: Props = $props();

    function findHint(file: OpenFile): string {
        if (file.place === null) {
            return "";
        }
        const otherFiles = files.filter((otherFile) => otherFile !== file);
        const otherPaths = otherFiles.flatMap(({ place }) => place?.path ?? []);
        return findFolderHint(file.place.path, otherPaths);
    }

    function scrollSideways(event: WheelEvent & { currentTarget: HTMLElement }): void {
        if (event.deltaX === 0) {
            event.currentTarget.scrollLeft += event.deltaY; // a mouse wheel only turns up and down
        }
    }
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

    <!-- lies over the bar line, which the tab on screen then covers -->
    <nav
        class="-mb-px flex min-w-0 flex-1 [scrollbar-width:none] self-stretch overflow-x-auto [&::-webkit-scrollbar]:hidden"
        aria-label="Open files"
        onwheel={scrollSideways}
    >
        {#each files as file (file)}
            <Tab
                {file}
                folderHint={findHint(file)}
                isShown={file === shownFile}
                onShow={() => onShow(file)}
                onClose={() => onClose(file)}
            />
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
