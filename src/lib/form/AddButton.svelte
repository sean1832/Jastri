<script lang="ts">
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import PlusIcon from "@lucide/svelte/icons/plus";
    import ShapesIcon from "@lucide/svelte/icons/shapes";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups, MenuItem } from "../controls/MenuEntries.svelte";
    import type { Clip } from "../document/clip";
    import type { Shape } from "../document/shape";
    import type { Template } from "../document/template";
    import type { ListValue, ObjectValue } from "../document/value";
    import type { FieldType } from "./field-types";
    import type { ItemType } from "./item-type";
    import type { PasteRequest } from "./row-clipboard";
    import { buildAddItems, buildLockedAddItems } from "./type-items";

    interface Props {
        /** Object or list to add to. */
        container: ObjectValue | ListValue;
        /** Settings of the object or list. */
        shape: Shape;
        /** Templates of the file. */
        templates: readonly Template[];
        /** Settings of the last item of a list. Not used for an object. */
        lastShape: Shape;
        /** Template that the last item of a list follows. Undefined for none. */
        lastTemplate?: Template;
        /** Whether the structure is locked. Only for a list with an item type. */
        isLocked: boolean;
        /** Entries that change the item type of the list. For a list with no row of its own. */
        itemTypes?: MenuGroups;
        /** Receives the picked type or template, and the item type of a new list. */
        onAdd: (type: FieldType | Template, itemType?: ItemType) => void;
        /** Receives what was pasted as JSON. */
        onPaste: (clip: Clip) => void;
        /** Show the box to paste JSON into. */
        onAskForJson: (request: PasteRequest) => void;
    }

    let {
        container,
        shape,
        templates,
        lastShape,
        lastTemplate,
        isLocked,
        itemTypes,
        onAdd,
        onPaste,
        onAskForJson,
    }: Props = $props();

    let button: HTMLButtonElement;
    let anchor = $state.raw<HTMLElement | null>(null);

    const pasteItem: MenuItem = {
        label: "Paste JSON...",
        icon: ClipboardPasteIcon,
        onSelect: () => onAskForJson({ text: "", onPaste, onCancel: () => button.focus() }),
    };

    const groups = $derived.by((): MenuGroups => {
        const addItems = isLocked
            ? buildLockedAddItems(container, shape, templates, onAdd)
            : buildAddItems(container, shape, templates, lastShape, lastTemplate, onAdd);
        if (itemTypes === undefined) {
            return [...addItems, [pasteItem]];
        }
        return [...addItems, [pasteItem], [{ label: "Change item type", icon: ShapesIcon, groups: itemTypes }]];
    });
</script>

<button
    bind:this={button}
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
