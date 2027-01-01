<script lang="ts">
    import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
    import Button from "../controls/Button.svelte";
    import { getShortcutHint } from "../controls/shortcuts";
    import type { FieldType } from "./field-types";
    import TypeButton from "./TypeButton.svelte";

    interface Props {
        /** Id of the value in the row. */
        valueId: number;
        /** Label of the row, for screen readers. */
        rowLabel: string;
        type: FieldType;
        /** Whether the row shows its type. False for an item that has the type of its list. */
        hasTypeButton: boolean;
        /** Name of the type, such as "List of Text". The one of the field type by default. */
        typeName?: string;
        /** What is wrong with the type. Null when nothing is. */
        problem: string | null;
        /** Name of the button that adds the extra fields of the value to its template. Undefined without any. */
        updateLabel?: string;
        /** Whether the structure is locked. */
        isLocked: boolean;
        isTypeMenuOpen: boolean;
        isMenuOpen: boolean;
        /** Whether the row is selected. The menu button of any other row only shows under the pointer. */
        isSelected: boolean;
        onUpdateTemplate: () => void;
        onToggleTypeMenu: () => void;
        onToggleMenu: () => void;
    }

    let {
        valueId,
        rowLabel,
        type,
        hasTypeButton,
        typeName,
        problem,
        updateLabel,
        isLocked,
        isTypeMenuOpen,
        isMenuOpen,
        isSelected,
        onUpdateTemplate,
        onToggleTypeMenu,
        onToggleMenu,
    }: Props = $props();
</script>

<!-- as high as a box of one line -->
<div class="relative flex h-7 items-center">
    {#if updateLabel !== undefined}
        <Button
            class="mr-1.5 max-w-50"
            data-tooltip="Add the extra fields to the template"
            tabindex={-1}
            onclick={onUpdateTemplate}
        >
            <span class="truncate">{updateLabel}</span>
        </Button>
    {/if}
    {#if hasTypeButton}
        <TypeButton
            id={`type-${valueId}`}
            {type}
            {typeName}
            {problem}
            {rowLabel}
            {isLocked}
            isOpen={isTypeMenuOpen}
            onclick={onToggleTypeMenu}
        />
    {/if}
    <!-- in the margin of the form, so it takes no room from the box -->
    <Button
        id={`menu-${valueId}`}
        variant="ghost"
        class={[
            "text-muted-foreground absolute left-full size-6.5 p-0",
            !isSelected && !isMenuOpen && "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
        ]
            .filter(Boolean)
            .join(" ")}
        data-tooltip="More actions"
        data-tooltip-keys={getShortcutHint("openMenu")}
        aria-label={`Actions for ${rowLabel}`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        tabindex={-1}
        onclick={onToggleMenu}
    >
        <EllipsisIcon />
    </Button>
</div>
