<script lang="ts">
    import FileIcon from "@lucide/svelte/icons/file-braces";
    import LockIcon from "@lucide/svelte/icons/lock";
    import XIcon from "@lucide/svelte/icons/x";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        /** File of the dragged tab. */
        file: OpenFile;
        /** Folder that tells the file from another one with the same name. Empty when the name is enough. */
        folderHint: string;
        /** Distance from the left of the window, in pixels. */
        left: number;
        /** Distance from the top of the window, in pixels. */
        top: number;
        /** Width of the tab, in pixels. */
        width: number;
        /** Height of the tab, in pixels. */
        height: number;
        element?: HTMLElement;
    }

    let { file, folderHint, left, top, width, height, element = $bindable() }: Props = $props();
</script>

<!-- see-through, as it covers the tabs it may land between -->
<div
    bind:this={element}
    class="text-accent-foreground pointer-events-none fixed top-0 left-0 z-40 flex px-1 py-1 opacity-80"
    style:width={`${width}px`}
    style:height={`${height}px`}
    style:transform={`translate(${left}px, ${top}px)`}
    aria-hidden="true"
    data-tab-ghost
>
    <!-- 1px less on both sides than in the tab, which has no border -->
    <div class="bg-background flex min-w-0 flex-1 items-center gap-1.5 rounded-md border pr-1.25 pl-1.75 shadow-md">
        <FileIcon class="text-muted-foreground size-4 shrink-0" />
        <span class="truncate">{file.name}</span>
        {#if folderHint !== ""}
            <span class="text-muted-foreground min-w-8 truncate text-xs">{folderHint}</span>
        {/if}
        {#if file.isLocked}
            <LockIcon class="size-3 shrink-0" />
        {/if}
        <span class="ml-auto grid size-4 shrink-0 place-items-center">
            {#if file.isUnsaved}
                <span class="size-2 rounded-full bg-current"></span>
            {:else}
                <XIcon class="size-4" />
            {/if}
        </span>
    </div>
</div>
