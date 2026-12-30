<script lang="ts">
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import Redo2Icon from "@lucide/svelte/icons/redo-2";
    import ScissorsIcon from "@lucide/svelte/icons/scissors";
    import SquareDashedTextIcon from "@lucide/svelte/icons/square-dashed-text";
    import Undo2Icon from "@lucide/svelte/icons/undo-2";
    import { toast } from "svelte-sonner";
    import { twMerge } from "tailwind-merge";
    import { MENU_ENTRY_CLASS, MENU_LIST_CLASS } from "./MenuEntries.svelte";
    import type { MenuItem } from "./MenuEntries.svelte";
    import { findMenuStart } from "./menu-point";
    import { SHORTCUT_KEY } from "./shortcut-key";
    import {
        copyText,
        cutText,
        findTextBox,
        hasTextToCopy,
        isReadOnlyBox,
        moveInUndo,
        pasteText,
        selectAllText,
    } from "./text-box";

    interface Props {
        /** Gives the text on the clipboard, empty without any. */
        onReadClipboard: () => Promise<string>;
    }

    /** Menu on screen. */
    interface OpenMenu {
        /** Place of the pointer, in pixels from the upper left corner of the window. */
        readonly x: number;
        readonly y: number;
        /** Entries with a line between the groups. */
        readonly groups: readonly (readonly MenuItem[])[];
    }

    const MODIFIER_KEYS = ["Alt", "AltGraph", "CapsLock", "Control", "Meta", "Shift"];

    let { onReadClipboard }: Props = $props();

    let menu = $state.raw<OpenMenu | null>(null);
    let list = $state.raw<HTMLElement>();
    let pointedItem = $state.raw<MenuItem | null>(null);
    let width = $state(0);
    let height = $state(0);

    // the web view offers Back and Reload
    function open(event: MouseEvent): void {
        if (event.defaultPrevented) {
            return; // a row or a line has a menu of its own
        }
        event.preventDefault();
        close();
        const box = findTextBox(event);
        if (box !== null) {
            menu = { x: event.clientX, y: event.clientY, groups: buildGroups(box) };
        }
    }

    function buildGroups(box: HTMLElement): readonly (readonly MenuItem[])[] {
        const isReadOnly = isReadOnlyBox(box);
        const hasText = hasTextToCopy(box);
        return [
            [
                {
                    label: "Undo",
                    icon: Undo2Icon,
                    hint: `${SHORTCUT_KEY}+Z`,
                    onSelect: () => moveInUndo(box, "undo"),
                },
                {
                    label: "Redo",
                    icon: Redo2Icon,
                    hint: `${SHORTCUT_KEY}+Y`,
                    onSelect: () => moveInUndo(box, "redo"),
                },
            ],
            [
                {
                    label: "Cut",
                    icon: ScissorsIcon,
                    hint: `${SHORTCUT_KEY}+X`,
                    isDisabled: isReadOnly || !hasText,
                    onSelect: () => void writeClipboard(cutText(box)),
                },
                {
                    label: "Copy",
                    icon: CopyIcon,
                    hint: `${SHORTCUT_KEY}+C`,
                    isDisabled: !hasText,
                    onSelect: () => void writeClipboard(copyText(box)),
                },
                {
                    label: "Paste",
                    icon: ClipboardPasteIcon,
                    hint: `${SHORTCUT_KEY}+V`,
                    isDisabled: isReadOnly,
                    onSelect: () => void paste(box),
                },
            ],
            [
                {
                    label: "Select all",
                    icon: SquareDashedTextIcon,
                    hint: `${SHORTCUT_KEY}+A`,
                    onSelect: () => selectAllText(box),
                },
            ],
        ];
    }

    async function writeClipboard(writing: Promise<void>): Promise<void> {
        try {
            await writing;
        } catch {
            toast("Could not copy to the clipboard.");
        }
    }

    async function paste(box: HTMLElement): Promise<void> {
        pasteText(box, await onReadClipboard());
    }

    function close(): void {
        menu = null;
        pointedItem = null;
    }

    function run(item: MenuItem): void {
        if (item.isDisabled) {
            return;
        }
        close();
        item.onSelect();
    }

    function closeOutside({ target }: Event): void {
        if (menu !== null && !(target instanceof Node && list?.contains(target))) {
            close();
        }
    }

    // the focus stays in the box, so its keys come here first
    function runKey(event: KeyboardEvent): void {
        if (menu === null || MODIFIER_KEYS.includes(event.key)) {
            return;
        }
        switch (event.key) {
            case "ArrowDown":
                point(1);
                break;
            case "ArrowUp":
                point(-1);
                break;
            case "Enter":
            case " ":
                if (pointedItem !== null) {
                    run(pointedItem);
                }
                break;
            case "Escape":
            case "Tab":
                close();
                break;
            default:
                close(); // typing, or a shortcut
                return;
        }
        event.preventDefault();
        event.stopPropagation();
    }

    function point(step: -1 | 1): void {
        const items = menu?.groups.flat().filter(({ isDisabled }) => !isDisabled) ?? [];
        const index = items.findIndex((item) => item === pointedItem);
        const start = step === 1 ? 0 : -1;
        pointedItem = items.at(index === -1 ? start : (index + step) % items.length) ?? null;
    }
</script>

<svelte:window
    oncontextmenu={open}
    onpointerdowncapture={closeOutside}
    onkeydowncapture={runKey}
    onscrollcapture={closeOutside}
    onfocusincapture={close}
    onresize={close}
    onblur={close}
/>

<!-- the focus stays in the box. A box without it would take a half-typed name, close its popover, and hide the selected text -->
{#if menu !== null}
    <!-- a press here is no press outside a dialog or popover -->
    <div
        bind:this={list}
        bind:offsetWidth={width}
        bind:offsetHeight={height}
        role="menu"
        tabindex="-1"
        aria-label="Text"
        class={twMerge(MENU_LIST_CLASS, "pointer-events-auto fixed z-60 w-55")}
        style:left={`${findMenuStart(menu.x, width, window.innerWidth)}px`}
        style:top={`${findMenuStart(menu.y, height, window.innerHeight)}px`}
        onpointerdowncapture={(event) => event.stopPropagation()}
        onmousedown={(event) => event.preventDefault()}
        onpointerleave={() => (pointedItem = null)}
    >
        {#each menu.groups as items, index (index)}
            {#if index > 0}
                <div role="separator" class="bg-border my-1 h-px"></div>
            {/if}
            {#each items as item (item.label)}
                <!-- svelte-ignore a11y_click_events_have_key_events -- the window takes the keys -->
                <div
                    role="menuitem"
                    tabindex="-1"
                    class={MENU_ENTRY_CLASS}
                    aria-disabled={item.isDisabled}
                    data-disabled={item.isDisabled ? "" : undefined}
                    data-highlighted={item === pointedItem ? "" : undefined}
                    onpointermove={() => (pointedItem = item.isDisabled ? null : item)}
                    onclick={() => run(item)}
                >
                    <item.icon class="text-muted-foreground size-4 shrink-0" />
                    <span class="grow">{item.label}</span>
                    <span class="text-muted-foreground text-xs">{item.hint}</span>
                </div>
            {/each}
        {/each}
    </div>
{/if}
