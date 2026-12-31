<script lang="ts">
    import BracesIcon from "@lucide/svelte/icons/braces";
    import Columns2Icon from "@lucide/svelte/icons/columns-2";
    import FormIcon from "@lucide/svelte/icons/form";
    import LockIcon from "@lucide/svelte/icons/lock";
    import LockOpenIcon from "@lucide/svelte/icons/lock-open";
    import type { Component } from "svelte";
    import type { FileView, OpenFile } from "./open-file.svelte";
    import TabList from "./TabList.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        onShow: (file: OpenFile) => void;
        /** Close a tab. Not yet confirmed when the file is unsaved. */
        onClose: (file: OpenFile) => void;
        /** Put a tab in another place. Receives its index afterwards. */
        onReorder: (file: OpenFile, index: number) => void;
        onToggleLock: (file: OpenFile) => void;
    }

    /** Button for the file on screen. */
    interface BarButton {
        readonly label: string;
        /** Whether it looks pressed. */
        readonly isOn: boolean;
        readonly Icon: Component;
        /** State for screen readers. Undefined when the label tells it. */
        readonly isPressed?: boolean;
        readonly isDisabled?: boolean;
        readonly onclick: () => void;
    }

    interface ViewButton {
        readonly view: FileView;
        readonly label: string;
        readonly Icon: Component;
    }

    const VIEW_BUTTONS: readonly ViewButton[] = [
        { view: "form", label: "Form", Icon: FormIcon },
        { view: "both", label: "Form and JSON", Icon: Columns2Icon },
        { view: "json", label: "JSON", Icon: BracesIcon },
    ];

    let { files, shownFile, onShow, onClose, onReorder, onToggleLock }: Props = $props();

    const lockLabel = $derived(shownFile?.isLocked ? "Unlock structure" : "Lock structure");
</script>

{#snippet button({ label, isOn, Icon, isPressed, isDisabled, onclick }: BarButton)}
    <button
        type="button"
        class={[
            "disabled:pointer-events-none disabled:opacity-40",
            "hover:bg-accent grid size-7 cursor-pointer place-items-center rounded-sm [&_svg]:size-4",
            isOn ? "bg-accent text-accent-foreground" : "text-muted-foreground",
        ]}
        data-tooltip={label}
        aria-label={label}
        aria-pressed={isPressed}
        disabled={isDisabled}
        onmousedown={(event) => event.preventDefault()}
        {onclick}
    >
        <Icon />
    </button>
{/snippet}

<!-- top of the box of the file. The part below it belongs to what is on screen -->
<div class="bg-frame rounded-t-panel relative box-content flex h-9 overflow-hidden border border-b-0">
    <!-- line below the bar. An element, as the shown tab covers its part of it -->
    <div class="pointer-events-none absolute inset-x-0 bottom-0 border-b"></div>
    <TabList {files} {shownFile} {onShow} {onClose} {onReorder} />
    <!-- buttons for the file on screen, as the editor actions of VS Code. A press leaves the focus in the form -->
    {#if shownFile !== null}
        <div class="flex shrink-0 items-center gap-1.5 pr-2 pl-1.5">
            <div role="group" aria-label="View" class="flex gap-0.5">
                {#each VIEW_BUTTONS as { view, label, Icon } (view)}
                    {@render button({
                        label,
                        isOn: shownFile.view === view,
                        Icon,
                        isPressed: shownFile.view === view,
                        onclick: () => (shownFile.view = view),
                    })}
                {/each}
            </div>
            <div class="bg-border h-4 w-px"></div>
            {@render button({
                label: lockLabel,
                isOn: shownFile.isLocked,
                Icon: shownFile.isLocked ? LockIcon : LockOpenIcon,
                isDisabled: shownFile.draft !== null, // an edit would replace the draft
                onclick: () => onToggleLock(shownFile),
            })}
        </div>
    {/if}
</div>
