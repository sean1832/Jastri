<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";
    import type { ListValue, ObjectValue } from "../document/value";

    interface Props {
        /** Object or list to add to. */
        container: ObjectValue | ListValue;
        /** Entries that add a value at the end. Empty where there is nothing to ask. */
        newItems: MenuGroups;
        /** Add a value at the end at once, when there are no entries. */
        onAdd: () => void;
    }

    let { container, newItems, onAdd }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    const hasMenu = $derived(newItems.length > 0);

    function run(button: HTMLElement): void {
        if (!hasMenu) {
            onAdd();
            return;
        }
        anchor = anchor === null ? button : null;
    }
</script>

<button
    type="button"
    id={`add-${container.id}`}
    class="text-link hover:bg-accent focus:bg-muted aria-expanded:bg-accent -mx-3.5 flex h-8 cursor-pointer items-center gap-2 justify-self-start rounded-sm pr-3.5 pl-2"
    data-stop
    data-container={container.id}
    aria-haspopup={hasMenu ? "menu" : undefined}
    aria-expanded={hasMenu ? anchor !== null : undefined}
    onclick={(event) => run(event.currentTarget)}
>
    <PlusIcon class="size-4" />
    {container.kind === "list" ? "Add item" : "Add field"}
</button>
<Menu {anchor} groups={newItems} onClose={() => (anchor = null)} />
