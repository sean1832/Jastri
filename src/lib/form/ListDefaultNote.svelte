<script lang="ts">
    import Button from "../controls/Button.svelte";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";

    interface Props {
        /** Id of the list. */
        listId: number;
        /** Entries that change the item type of the list. For a list with no row of its own. */
        itemTypes?: MenuGroups;
    }

    let { listId, itemTypes }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);
</script>

<!-- in place of the Add button -->
<div
    id={`add-${listId}`}
    class="text-muted-foreground focus:bg-muted -mx-3.5 flex min-h-8 items-center gap-2 rounded-sm px-3.5 outline-none"
    tabindex="-1"
    data-stop
>
    Starts empty in a new copy
    {#if itemTypes !== undefined}
        <Button
            aria-haspopup="menu"
            aria-expanded={anchor !== null}
            onclick={(event) => (anchor = anchor === null ? event.currentTarget : null)}
        >
            Change item type
        </Button>
        <Menu {anchor} groups={itemTypes} onClose={() => (anchor = null)} />
    {/if}
</div>
