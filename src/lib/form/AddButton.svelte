<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import ShapesIcon from "@lucide/svelte/icons/shapes";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";
    import type { ListValue, ObjectValue } from "../document/value";

    interface Props {
        /** Object or list to add to. */
        container: ObjectValue | ListValue;
        /** Entries that add a value at the end. */
        newItems: MenuGroups;
        /** Entries that change the item type of the list. For a list with no row of its own. */
        itemTypes?: MenuGroups;
    }

    let { container, newItems, itemTypes }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    const groups = $derived.by((): MenuGroups => {
        if (itemTypes === undefined) {
            return newItems;
        }
        return [...newItems, [{ label: "Change item type", icon: ShapesIcon, groups: itemTypes }]];
    });
</script>

<button
    type="button"
    id={`add-${container.id}`}
    class="text-link hover:bg-accent focus:bg-muted aria-expanded:bg-accent -mx-3.5 flex h-8 cursor-pointer items-center gap-2 justify-self-start rounded-sm pr-3.5 pl-2"
    data-stop
    data-container={container.id}
    aria-haspopup="menu"
    aria-expanded={anchor !== null}
    onclick={(event) => (anchor = anchor === null ? event.currentTarget : null)}
>
    <PlusIcon class="size-4" />
    {container.kind === "list" ? "Add item" : "Add field"}
</button>
<Menu {anchor} {groups} onClose={() => (anchor = null)} />
