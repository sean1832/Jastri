<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";

    interface Props {
        /** Name of the field that the item lacks. */
        name: string;
        /** Id of the group that lacks it. */
        groupId: number;
        /** Add the field. */
        onAdd: () => void;
    }

    let { name, groupId, onAdd }: Props = $props();
</script>

<!-- lines up with the heading of a group or list -->
<button
    type="button"
    class="text-muted-foreground hover:bg-accent focus:bg-muted -mx-3.5 flex h-9 w-[calc(100%+28px)] cursor-pointer items-center gap-1.5 border-t pr-3.5 pl-1.5 text-left whitespace-nowrap"
    title={`Add ${name}`}
    aria-label={`Add ${name}`}
    data-stop
    data-container={groupId}
    onclick={onAdd}
>
    <PlusIcon class="size-4 shrink-0" />
    <span class="truncate font-semibold">{name}</span>
    <span>Not set</span>
</button>
