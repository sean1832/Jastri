<script lang="ts">
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import PlusIcon from "@lucide/svelte/icons/plus";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/MenuEntries.svelte";
    import type { Shape } from "../document/shape";
    import type { Template } from "../document/template";
    import type { GroupValue, JsonValue, ListValue } from "../document/value";
    import type { FieldType } from "./field-types";
    import PasteDialog from "./PasteDialog.svelte";
    import { buildAddItems } from "./type-items";

    interface Props {
        /** Group or list to add to. */
        container: GroupValue | ListValue;
        /** Settings that the items of the list share. Not used for a group. */
        itemShape: Shape;
        /** Template that the list follows. Undefined for none. */
        itemTemplate: Template | undefined;
        onAdd: (type: FieldType | Template) => void;
        /** Receives a value that was pasted as JSON. */
        onPaste: (value: JsonValue) => void;
    }

    let { container, itemShape, itemTemplate, onAdd, onPaste }: Props = $props();

    let button: HTMLButtonElement;
    let anchor = $state.raw<HTMLElement | null>(null);
    let isPasting = $state(false);

    const pasteItem: MenuItem = {
        label: "Paste JSON...",
        icon: ClipboardPasteIcon,
        onSelect: () => (isPasting = true),
    };

    const groups = $derived([...buildAddItems(container, itemShape, itemTemplate, onAdd), [pasteItem]]);
</script>

<button
    bind:this={button}
    type="button"
    id={`add-${container.id}`}
    class="text-link hover:bg-accent focus:bg-muted aria-expanded:bg-accent -mx-3.5 flex h-8 cursor-pointer items-center gap-2 rounded-sm pr-3.5 pl-2"
    data-stop
    aria-haspopup="menu"
    aria-expanded={anchor !== null}
    onclick={(event) => (anchor = anchor === null ? event.currentTarget : null)}
>
    <PlusIcon class="size-4" />
    {container.kind === "list" ? "Add item" : "Add field"}
</button>
<Menu {anchor} {groups} onClose={() => (anchor = null)} />
<PasteDialog isOpen={isPasting} onClose={() => (isPasting = false)} {onPaste} onCancel={() => button.focus()} />
