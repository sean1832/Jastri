<script lang="ts">
    import LockIcon from "@lucide/svelte/icons/lock";
    import XIcon from "@lucide/svelte/icons/x";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        file: OpenFile;
        /** Folder that tells the file from another one with the same name. Empty when the name is enough. */
        folderHint: string;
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

    let { file, folderHint, isShown, isLifted, shift, onPress, onShow, onClose }: Props = $props();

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

<!-- the tab on screen covers the bar line and joins the page below -->
<div
    bind:this={tab}
    role="presentation"
    class={[
        "group border-sidebar-border text-muted-foreground hover:bg-background data-[shown=true]:bg-background data-[shown=true]:text-accent-foreground relative flex max-w-60 shrink-0 border-r shadow-[inset_0_-1px_var(--color-sidebar-border)] data-[shown=true]:shadow-[inset_0_1px_var(--color-primary)]",
        shift !== undefined && "transition-[translate] duration-150 ease-out motion-reduce:transition-none",
        isLifted && "opacity-0",
    ]}
    style:translate={shift === undefined ? undefined : `${shift}px`}
    data-tab
    data-shown={isShown}
    onmousedown={stopMiddleScroll}
    onauxclick={closeOnMiddleClick}
>
    <button
        type="button"
        class="flex min-w-0 cursor-pointer items-center gap-1.5 pr-8 pl-3.5 focus-visible:-outline-offset-1"
        data-tooltip={file.place?.path}
        aria-current={isShown ? "page" : undefined}
        onpointerdown={(event) => onPress(event, tab)}
        onclick={onShow}
    >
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
        class="group/close hover:bg-accent absolute inset-y-0 right-1.5 my-auto grid size-5 cursor-pointer place-items-center rounded-sm opacity-0 group-hover:opacity-100 group-data-[shown=true]:opacity-100 focus-visible:opacity-100 data-[unsaved=true]:opacity-100 pointer-coarse:opacity-100"
        data-tooltip="Close"
        data-tooltip-keys={`${SHORTCUT_KEY}+W`}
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
