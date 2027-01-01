<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import Button from "../controls/Button.svelte";
    import { getItemTypeName } from "./item-type";
    import type { ItemType } from "./item-type";

    interface Props {
        /** Id of the list. */
        listId: number;
        /** Type of the items. Undefined for a list that has none yet. */
        itemType: ItemType | undefined;
        /** Whether the type cannot be changed. Only its name is left then. */
        isLocked: boolean;
        /** Whether the menu of item types is open. */
        isOpen: boolean;
        /** Whether Tab stops here. For a list with no row, whose menu offers the same. */
        isTabStop?: boolean;
        onclick: () => void;
    }

    let { listId, itemType, isLocked, isOpen, isTabStop = false, onclick }: Props = $props();

    const name = $derived(itemType === undefined ? "Choose type" : getItemTypeName(itemType));
</script>

{#if isLocked}
    {#if itemType !== undefined}
        <span class="text-muted-foreground max-w-50 truncate text-xs" data-tooltip="Type of every item">{name}</span>
    {/if}
{:else}
    <Button
        id={`item-type-${listId}`}
        variant="ghost"
        class="text-muted-foreground aria-expanded:bg-accent pointer-events-auto max-w-50 min-w-0 gap-0.5 px-1.5"
        data-tooltip="Change the type of every item"
        aria-label={`Type of every item, ${name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        tabindex={isTabStop ? 0 : -1}
        {onclick}
    >
        <span class="truncate">{name}</span>
        <ChevronDownIcon class="size-3.5!" />
    </Button>
{/if}
