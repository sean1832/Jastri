<script lang="ts">
    import FileIcon from "@lucide/svelte/icons/file-braces";
    import LockIcon from "@lucide/svelte/icons/lock";
    import XIcon from "@lucide/svelte/icons/x";
    import { getShortcutHint } from "../controls/shortcuts";
    import type { OpenFile } from "./open-file.svelte";
    import TabShape from "./TabShape.svelte";

    interface Props {
        file: OpenFile;
        /** Folder that tells the file from another one with the same name. Empty when the name is enough. */
        folderHint: string;
        /** Whether it is the one at the left end. */
        isFirst: boolean;
        /** Whether the file is on screen. */
        isShown: boolean;
        /** Whether a copy of the tab is dragged in its place. */
        isLifted: boolean;
        /** Distance to the right that makes room for a dragged tab, in pixels. Undefined when no tab is dragged. */
        shift?: number;
        /** Press on the tab, not on its close button. It can become a click or a drag. */
        onPress: (event: PointerEvent, tab: HTMLElement) => void;
        onShow: () => void;
        onClose: () => void;
    }

    const MIDDLE_BUTTON = 1;

    let { file, folderHint, isFirst, isShown, isLifted, shift, onPress, onShow, onClose }: Props = $props();

    let tab: HTMLElement;

    $effect(() => {
        if (isShown) {
            tab.scrollIntoView({ block: "nearest", inline: "nearest" }); // the bar may hold more tabs than fit
        }
    });

    function closeOnMiddleClick(event: MouseEvent): void {
        if (event.button === MIDDLE_BUTTON) {
            onClose();
        }
    }

    function stopMiddleScroll(event: MouseEvent): void {
        if (event.button === MIDDLE_BUTTON) {
            event.preventDefault(); // Windows scrolls with a held middle button
        }
    }
</script>

<!-- the room between two tabs is part of them, so that a drag measures no gaps -->
<div
    bind:this={tab}
    role="presentation"
    class={[
        // the curves of the shown tab reach over its neighbors
        "group relative flex max-w-66 shrink-0 scroll-mx-1 px-1 py-1 data-[shown=true]:z-1",
        shift !== undefined && "transition-[translate] duration-150 ease-out motion-reduce:transition-none",
        isLifted && "opacity-0",
    ]}
    style:translate={shift === undefined ? undefined : `${shift}px`}
    data-tab
    data-shown={isShown}
    onmousedown={stopMiddleScroll}
    onauxclick={closeOnMiddleClick}
>
    {#if isShown}
        <TabShape {isFirst} />
    {/if}
    <div
        class={[
            "relative flex min-w-0 rounded-md",
            isShown ? "text-accent-foreground" : "text-muted-foreground hover:bg-accent",
        ]}
    >
        <button
            type="button"
            class="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md pr-7 pl-2 focus-visible:-outline-offset-1"
            data-tooltip={file.place?.path}
            aria-current={isShown ? "page" : undefined}
            onpointerdown={(event) => onPress(event, tab)}
            onclick={onShow}
        >
            <FileIcon class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            <span class="truncate">{file.name}</span>
            {#if folderHint !== ""}
                <span class="text-muted-foreground min-w-8 truncate text-xs">{folderHint}</span>
            {/if}
            {#if file.isLocked}
                <span class="shrink-0" data-tooltip="The structure is locked">
                    <LockIcon class="size-3" aria-hidden="true" />
                    <span class="sr-only">, locked</span>
                </span>
            {/if}
            {#if file.isUnsaved}
                <span class="sr-only">, unsaved changes</span>
            {/if}
        </button>
        <!-- a dot while unsaved, as in VS Code -->
        <button
            type="button"
            class="group/close hover:bg-accent absolute inset-y-0 right-1 my-auto grid size-5 cursor-pointer place-items-center rounded-sm opacity-0 group-hover:opacity-100 group-data-[shown=true]:opacity-100 focus-visible:opacity-100 data-[unsaved=true]:opacity-100 pointer-coarse:opacity-100"
            data-tooltip="Close"
            data-tooltip-keys={getShortcutHint("close")}
            aria-label={`Close ${file.name}`}
            data-unsaved={file.isUnsaved}
            onclick={onClose}
        >
            {#if file.isUnsaved}
                <span
                    class="size-2 rounded-full bg-current group-hover/close:hidden group-focus-visible/close:hidden"
                    aria-hidden="true"
                ></span>
                <XIcon class="hidden size-4 group-hover/close:block group-focus-visible/close:block" />
            {:else}
                <XIcon class="size-4" />
            {/if}
        </button>
    </div>
</div>
