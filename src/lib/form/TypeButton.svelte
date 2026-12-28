<script lang="ts">
    import Button from "../controls/Button.svelte";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";

    interface Props {
        id: string;
        /** Current type, shown as an icon. */
        type: FieldType;
        /** Label of the row, for screen readers. */
        rowLabel: string;
        /** Whether the menu of types is open. */
        isOpen: boolean;
        /** Whether Tab stops here. For a value with no row that the arrow keys reach. */
        isTabStop?: boolean;
        onclick: () => void;
    }

    let { id, type, rowLabel, isOpen, isTabStop = false, onclick }: Props = $props();

    const look = $derived(getFieldTypeLook(type));
</script>

<Button
    {id}
    variant="ghost"
    class="text-muted-foreground size-6.5 p-0"
    title={`${look.label}. Click to change the type`}
    aria-label={`Type of ${rowLabel}, ${look.label}`}
    aria-haspopup="menu"
    aria-expanded={isOpen}
    tabindex={isTabStop ? 0 : -1}
    {onclick}
>
    <look.icon />
</Button>
