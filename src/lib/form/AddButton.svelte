<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/Menu.svelte";
    import type { GroupValue, ListValue } from "../document/value";
    import { FIELD_TYPES } from "./field-types";
    import type { FieldType } from "./field-types";

    interface Props {
        /** Group or list to add to. */
        container: GroupValue | ListValue;
        onAdd: (type: FieldType) => void;
    }

    let { container, onAdd }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    // most lists hold one type, so the type of the last item comes first
    const lastType = $derived(container.kind === "list" ? container.items.at(-1)?.value.kind : undefined);
    const likelyItems = $derived(buildItems((type) => type === lastType, "Same as last"));
    const otherItems = $derived(buildItems((type) => type !== lastType));
    const groups = $derived([likelyItems, otherItems].filter((items) => items.length > 0));

    function buildItems(isShown: (type: FieldType) => boolean, hint?: string): readonly MenuItem[] {
        const looks = FIELD_TYPES.filter(({ type }) => isShown(type));
        return looks.map(({ type, label, icon }) => ({ label, icon, hint, onSelect: () => onAdd(type) }));
    }
</script>

<button
    type="button"
    id={`add-${container.id}`}
    class="text-link hover:bg-accent aria-expanded:bg-accent -mx-3.5 flex h-8 cursor-pointer items-center gap-2 rounded-sm pr-3.5 pl-2"
    aria-haspopup="menu"
    aria-expanded={anchor !== null}
    onclick={(event) => (anchor = anchor === null ? event.currentTarget : null)}
>
    <PlusIcon class="size-4" />
    {container.kind === "list" ? "Add item" : "Add field"}
</button>
<Menu {anchor} {groups} onClose={() => (anchor = null)} />
