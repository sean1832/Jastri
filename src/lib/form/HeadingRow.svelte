<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import type { Snippet } from "svelte";
    import DescriptionMark from "./DescriptionMark.svelte";
    import ExtraMark from "./ExtraMark.svelte";
    import TemplateTag from "./TemplateTag.svelte";

    interface Props {
        /** Id of the group or list. */
        valueId: number;
        label: string;
        /** Help text of the field. Undefined for none. */
        description?: string;
        /** Short text on the content, beside the label. */
        summary: string;
        /** Name of the template that the group or list follows. Undefined for none. */
        templateName?: string;
        /** Show the template that the group or list follows. */
        onOpenTemplate: () => void;
        /** Key of the field, which the user can change. Undefined for an item. */
        fieldKey?: string;
        /** Whether the template of the item does not have the field. */
        isExtra: boolean;
        isOpen: boolean;
        isSelected: boolean;
        /** Box for the name, in place of the label. Undefined while the name is not edited. */
        nameBox?: Snippet;
        /** Buttons at the end of the row. */
        actions: Snippet;
        onSelect: () => void;
        onToggle: () => void;
        onRename: () => void;
        onkeydown: (event: KeyboardEvent) => void;
    }

    let {
        valueId,
        label,
        description,
        summary,
        templateName,
        onOpenTemplate,
        fieldKey,
        isExtra,
        isOpen,
        isSelected,
        nameBox,
        actions,
        onSelect,
        onToggle,
        onRename,
        onkeydown,
    }: Props = $props();

    const headingParts = $derived([label, summary, templateName, isExtra ? "extra" : undefined].filter(Boolean));
</script>

<div
    role="presentation"
    id={`row-${valueId}`}
    class={[
        "hover:bg-accent relative -mx-3.5 flex h-9 items-center border-t pr-3.5 whitespace-nowrap outline-none",
        isSelected && "bg-muted",
    ]}
    tabindex="-1"
    data-stop
    onfocusin={onSelect}
    {onkeydown}
>
    <!-- covers the heading, the name and the row buttons lie on top -->
    <button
        type="button"
        id={`heading-${valueId}`}
        class="absolute inset-0 cursor-pointer"
        aria-label={headingParts.join(", ")}
        aria-expanded={isOpen}
        onclick={onToggle}
    ></button>
    <div class="pointer-events-none relative flex min-w-0 flex-1 items-center gap-1.5 pl-1.5">
        <ChevronRightIcon class="text-muted-foreground size-4 shrink-0 data-[open=true]:rotate-90" data-open={isOpen} />
        {#if nameBox !== undefined}
            <div class="pointer-events-auto -ml-2 min-w-60">{@render nameBox()}</div>
        {:else if fieldKey === undefined}
            <span class="text-accent-foreground truncate font-semibold">{label}</span>
        {:else}
            <!-- same size and place as the name box -->
            <button
                type="button"
                class="text-accent-foreground hover:border-input pointer-events-auto -ml-2 h-7 cursor-text truncate rounded-sm border border-transparent px-1.75 font-semibold"
                data-tooltip={label === fieldKey ? "Rename" : `Rename ${fieldKey}`}
                data-tooltip-keys="F2"
                tabindex={-1}
                onclick={onRename}
            >
                {label}
            </button>
            {#if description !== undefined}
                <DescriptionMark {label} text={description} />
            {/if}
            {#if isExtra}
                <ExtraMark />
            {/if}
        {/if}
        {#if templateName !== undefined}
            <TemplateTag name={templateName} onclick={onOpenTemplate} />
        {/if}
        <span class="text-muted-foreground min-w-0 truncate">{summary}</span>
    </div>
    {@render actions()}
</div>
