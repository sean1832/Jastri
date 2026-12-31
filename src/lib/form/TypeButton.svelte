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
        /** Whether the type cannot be changed. Only the icon is left then. */
        isLocked: boolean;
        /** Whether the menu of types is open. */
        isOpen: boolean;
        /** Whether Tab stops here. For a value with no row that the arrow keys reach. */
        isTabStop?: boolean;
        onclick: () => void;
    }

    let {
        id,
        type,
        typeName,
        problem = null,
        rowLabel,
        isLocked,
        isOpen,
        isTabStop = false,
        onclick,
    }: Props = $props();

    const look = $derived(getFieldTypeLook(type));
    const name = $derived(typeName ?? look.label);
    const label = $derived(`Type of ${rowLabel}, ${name}${problem === null ? "" : `. ${problem}`}`);
    const color = $derived.by(() => {
        if (problem !== null) {
            return "text-destructive";
        }
        switch (type) {
            case "object":
                return "text-object";
            case "list":
                return "text-list";
            default:
                return "text-muted-foreground";
        }
    });
</script>

{#if isLocked}
    <span
        {id}
        role="img"
        class={["grid size-6.5 place-items-center", color]}
        data-tooltip={problem ?? name}
        aria-label={label}
    >
        <look.icon class="size-4" />
    </span>
{:else}
    <Button
        {id}
        variant="ghost"
        class={`${color} size-6.5 p-0`}
        data-tooltip={`${problem ?? `${name}.`} Click to change the type`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        tabindex={isTabStop ? 0 : -1}
        {onclick}
    >
        <look.icon />
    </Button>
{/if}
