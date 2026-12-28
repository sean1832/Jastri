<script lang="ts">
    import type { OpenFile } from "./open-file.svelte";
    import { findFolderHint } from "./path-parts";
    import Tab from "./Tab.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        onShow: (file: OpenFile) => void;
        /** Close a tab. Not yet confirmed when the file is unsaved. */
        onClose: (file: OpenFile) => void;
    }

    let { files, shownFile, onShow, onClose }: Props = $props();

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

<div class="bg-sidebar border-sidebar-border flex h-10 shrink-0 border-b">
    <!-- lies over the bar line, which the tab on screen then covers -->
    <nav
        class="-mb-px flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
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
</div>
