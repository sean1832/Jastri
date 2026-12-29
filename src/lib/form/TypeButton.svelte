<script lang="ts">
    import Button from "../controls/Button.svelte";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";

    interface Props {
        id: string;
        /** Current type, shown as an icon. */
        type: FieldType;
        /** Name of the type, such as "List of Text". The one of the field type by default. */
        typeName?: string;
        /** What is wrong with the type. Null when nothing is. */
        problem?: string | null;
        /** Label of the row, for screen readers. */
        rowLabel: string;
        /** Whether the menu of types is open. */
        isOpen: boolean;
        /** Whether Tab stops here. For a value with no row that the arrow keys reach. */
        isTabStop?: boolean;
        onclick: () => void;
    }

    let { id, type, typeName, problem = null, rowLabel, isOpen, isTabStop = false, onclick }: Props = $props();

    const look = $derived(getFieldTypeLook(type));
    const name = $derived(typeName ?? look.label);
</script>

<Button
    {id}
    variant="ghost"
    class={problem === null ? "text-muted-foreground size-6.5 p-0" : "text-destructive size-6.5 p-0"}
    data-tooltip={`${problem ?? `${name}.`} Click to change the type`}
    aria-label={`Type of ${rowLabel}, ${name}${problem === null ? "" : `. ${problem}`}`}
    aria-haspopup="menu"
    aria-expanded={isOpen}
    tabindex={isTabStop ? 0 : -1}
    {onclick}
>
    <look.icon />
</Button>
