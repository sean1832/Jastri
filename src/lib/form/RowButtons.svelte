<script lang="ts">
    import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
    import Button from "../controls/Button.svelte";
    import type { FieldType } from "./field-types";
    import TypeButton from "./TypeButton.svelte";

    interface Props {
        /** Id of the value in the row. */
        valueId: number;
        /** Label of the row, for screen readers. */
        rowLabel: string;
        type: FieldType;
        /** Name of the type, such as "List of Text". The one of the field type by default. */
        typeName?: string;
        /** What is wrong with the type. Null when nothing is. */
        problem: string | null;
        isTypeMenuOpen: boolean;
        isMenuOpen: boolean;
        onToggleTypeMenu: () => void;
        onToggleMenu: () => void;
    }

    let {
        valueId,
        rowLabel,
        type,
        typeName,
        problem,
        isTypeMenuOpen,
        isMenuOpen,
        onToggleTypeMenu,
        onToggleMenu,
    }: Props = $props();
</script>

<div class="relative flex items-start">
    <TypeButton
        id={`type-${valueId}`}
        {type}
        {typeName}
        {problem}
        {rowLabel}
        isOpen={isTypeMenuOpen}
        onclick={onToggleTypeMenu}
    />
    <Button
        id={`menu-${valueId}`}
        variant="ghost"
        class="text-muted-foreground size-6.5 p-0"
        title="More actions (Ctrl+.)"
        aria-label={`Actions for ${rowLabel}`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        tabindex={-1}
        onclick={onToggleMenu}
    >
        <EllipsisIcon />
    </Button>
</div>
