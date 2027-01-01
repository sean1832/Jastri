<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import type { Snippet } from "svelte";
    import { getShortcutHint } from "../controls/shortcuts";
    import type { SearchQuery } from "../document/search";
    import type { FieldSettings } from "../document/shape";
    import type { ListValue, ObjectValue } from "../document/value";
    import { buildCount } from "./entry-labels";
    import EntryCount from "./EntryCount.svelte";
    import ExtraMark from "./ExtraMark.svelte";
    import { REPEATED_NAME_MESSAGE } from "./field-name";
    import FieldMarks from "./FieldMarks.svelte";
    import MarkedKey from "./MarkedKey.svelte";
    import RequiredMark from "./RequiredMark.svelte";
    import { getRowColor } from "./row-color";
    import TemplateTag from "./TemplateTag.svelte";

    interface Props {
        /** Object or list below the heading. */
        value: ObjectValue | ListValue;
        label: string;
        /** Settings of the field, shown as marks beside its key. None for an item. */
        field: FieldSettings;
        /** Short text on the content, after the number of fields or items. Empty for none. */
        summary: string;
        /** Button for the type of the items. Undefined for an object. */
        itemTypeButton?: Snippet;
        /** Name of the template that the object or list follows. Undefined for none. */
        templateName?: string;
        /** Show the template that the object or list follows. */
        onOpenTemplate: () => void;
        /** Whether the row is an item, which has no name to change. */
        isItem: boolean;
        /** Whether the template of the item does not have the field. */
        isExtra: boolean;
        /** Whether an earlier field of the object has the same name. */
        isRepeated: boolean;
        /** Whether the structure is locked, so the name and the template cannot change. */
        isLocked: boolean;
        /** Whether a value inside has a problem. */
        hasInnerProblem: boolean;
        isOpen: boolean;
        isSelected: boolean;
        /** Whether other rows are selected with it. */
        isOneOfSeveral?: boolean;
        /** Text to mark in the name. Null marks nothing. */
        searchQuery: SearchQuery | null;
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
        value,
        label,
        field,
        summary,
        itemTypeButton,
        templateName,
        onOpenTemplate,
        isItem,
        isExtra,
        isRepeated,
        isLocked,
        hasInnerProblem,
        isOpen,
        isSelected,
        isOneOfSeveral = false,
        searchQuery,
        nameBox,
        actions,
        onSelect,
        onToggle,
        onRename,
        onkeydown,
    }: Props = $props();

    const hasDot = $derived(hasInnerProblem && !isOpen); // an open one shows the problem itself
    const count = $derived(buildCount(value));
    const headingParts = $derived(
        [
            label,
            field.isRequired ? "required" : undefined,
            count,
            summary,
            templateName,
            isExtra ? "extra" : undefined,
            isRepeated ? "repeated name" : undefined,
            hasDot ? "problem inside" : undefined,
        ].filter(Boolean),
    );
</script>

<div
    role="presentation"
    id={`row-${value.id}`}
    class={[
        "group/row relative -mr-7.75 -ml-3.5 flex h-9 items-center border-t pr-7.75 whitespace-nowrap outline-none",
        getRowColor(isSelected, isOneOfSeveral),
        isOneOfSeveral && "before:-top-px", // over the line above the heading
    ]}
    tabindex="-1"
    data-stop
    onfocusin={onSelect}
    {onkeydown}
>
    <!-- covers the heading, the name and the row buttons lie on top -->
    <button
        type="button"
        id={`heading-${value.id}`}
        class="absolute inset-0 cursor-pointer"
        aria-label={headingParts.join(", ")}
        aria-expanded={isOpen}
        onclick={onToggle}
    ></button>
    <div class="pointer-events-none relative flex min-w-0 flex-1 items-center gap-1.5 pl-1.5">
        <ChevronRightIcon class="text-muted-foreground size-4 shrink-0 data-[open=true]:rotate-90" data-open={isOpen} />
        {#if nameBox !== undefined}
            <div class="pointer-events-auto -ml-2 min-w-60">{@render nameBox()}</div>
        {:else if isItem || isLocked}
            <span class="text-accent-foreground flex min-w-0 font-semibold">
                <span class={["truncate", isRepeated && "text-destructive underline"]}>
                    <MarkedKey text={label} searchQuery={isItem ? null : searchQuery} />
                </span>
                {#if field.isRequired}
                    <RequiredMark />
                {/if}
            </span>
        {:else}
            <!-- same size and place as the name box -->
            <button
                type="button"
                class={[
                    "text-accent-foreground pointer-events-auto -ml-2 flex h-7 min-w-0 cursor-text items-center rounded-sm border px-1.75 font-semibold",
                    isRepeated ? "border-destructive" : "hover:border-input border-transparent",
                ]}
                data-tooltip={isRepeated ? `${REPEATED_NAME_MESSAGE} Click to rename` : "Rename"}
                data-tooltip-keys={getShortcutHint("rename")}
                tabindex={-1}
                onclick={onRename}
            >
                <span class="truncate"><MarkedKey text={label} {searchQuery} /></span>
                {#if field.isRequired}
                    <RequiredMark />
                {/if}
            </button>
        {/if}
        {#if nameBox === undefined}
            {#if isExtra}
                <ExtraMark />
            {/if}
            <FieldMarks {label} {field} />
        {/if}
        <!-- lies on top of the heading, so it passes a click on -->
        <span
            role="presentation"
            class="pointer-events-auto flex h-7 shrink-0 cursor-pointer items-center"
            data-tooltip={count}
            onclick={onToggle}
        >
            <EntryCount {value} />
        </span>
        {@render itemTypeButton?.()}
        {#if templateName !== undefined}
            <TemplateTag name={templateName} onclick={isLocked ? undefined : onOpenTemplate} />
        {/if}
        <span class="text-muted-foreground min-w-0 truncate">{summary}</span>
    </div>
    {#if hasDot}
        <!-- lies on top of the heading, so it passes a click on -->
        <span
            role="presentation"
            class="relative grid size-6.5 shrink-0 cursor-pointer place-items-center"
            data-tooltip="There is a problem inside"
            onclick={onToggle}
        >
            <span class="bg-destructive size-1.5 rounded-full"></span>
        </span>
    {/if}
    {@render actions()}
</div>
