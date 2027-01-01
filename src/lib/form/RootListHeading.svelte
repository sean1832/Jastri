<script lang="ts">
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
    import type { Snippet } from "svelte";
    import Button from "../controls/Button.svelte";
    import Menu from "../controls/Menu.svelte";
    import type { ListValue } from "../document/value";
    import { buildCount } from "./entry-labels";
    import EntryCount from "./EntryCount.svelte";

    interface Props {
        /** List that is the root, so it has no row of its own. */
        list: ListValue;
        /** Button for the type of the items. */
        itemTypeButton: Snippet;
        /** Ask for JSON to add at the end. Undefined where the list takes no items. */
        onPasteJson?: () => void;
    }

    let { list, itemTypeButton, onPasteJson }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    const pasteItem = $derived({
        label: "Paste JSON...",
        icon: ClipboardPasteIcon,
        onSelect: () => onPasteJson?.(),
    });
</script>

<div class="relative -mr-7.75 flex h-9 items-center gap-1.5 pr-7.75">
    <span class="flex h-7 items-center" data-tooltip={buildCount(list)}><EntryCount value={list} /></span>
    {@render itemTypeButton()}
    {#if onPasteJson !== undefined}
        <!-- in the margin, as in a row -->
        <Button
            variant="ghost"
            class="text-muted-foreground absolute right-1.25 size-6.5 p-0"
            data-tooltip="More actions"
            aria-label="Actions for the list"
            aria-haspopup="menu"
            aria-expanded={anchor !== null}
            onclick={(event) => (anchor = anchor === null ? event.currentTarget : null)}
        >
            <EllipsisIcon />
        </Button>
        <Menu {anchor} groups={[[pasteItem]]} onClose={() => (anchor = null)} />
    {/if}
</div>
