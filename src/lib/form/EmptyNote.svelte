<script lang="ts">
    import Button from "../controls/Button.svelte";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";

    interface Props {
        /** Id of the object or list. */
        containerId: number;
        text: string;
        /** Entries that change the item type of the list. For a list with no row of its own. */
        itemTypes?: MenuGroups;
    }

    let { containerId, text, itemTypes }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);
</script>

<!-- in place of the Add button and of the rows -->
<div
    id={`add-${containerId}`}
    class="text-muted-foreground focus:bg-muted -mr-7.75 -ml-3.5 flex min-h-8 items-center gap-2 rounded-sm px-3.5 outline-none"
    tabindex="-1"
    data-stop
    data-container={containerId}
>
    {text}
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
