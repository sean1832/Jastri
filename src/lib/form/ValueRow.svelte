<script lang="ts">
    import type { Snippet } from "svelte";
    import { isValueFound } from "../document/search";
    import type { SearchQuery } from "../document/search";
    import type { Shape } from "../document/shape";
    import type { JsonValue, PrimitiveValue } from "../document/value";
    import ExtraMark from "./ExtraMark.svelte";
    import type { FieldType } from "./field-types";
    import MarkedKey from "./MarkedKey.svelte";
    import RequiredMark from "./RequiredMark.svelte";
    import ValueBox from "./ValueBox.svelte";

    interface Props {
        label: string;
        /** Whether the field must not be blank. The name box shows it by itself. */
        isRequired?: boolean;
        /** Whether the value is an item. Its label is then a plain number. */
        isItem: boolean;
        value: PrimitiveValue;
        /** Whether the value is not in the file, as for a field that an item lacks. Its box is then empty. */
        isMissing?: boolean;
        /** Whether the value is a default of a template. */
        isDefault: boolean;
        /** Whether the template of the item does not have the field. */
        isExtra?: boolean;
        /** Whether an earlier field of the object has the same name. The name box shows it by itself. */
        isRepeated?: boolean;
        /** Whether the structure is locked, so the value keeps its type and its settings. */
        isLocked: boolean;
        /** Whether a template remembers the field, so that it can be cleared out of the file. */
        isRemembered?: boolean;
        /** Number for a cleared number, which is a null. */
        type: FieldType;
        /** Settings of the value. */
        shape: Shape;
        /** Message for a value that another item of the list has too. Undefined for none. */
        repeatMessage?: string;
        isSelected: boolean;
        /** Text to mark in the keys and values. Null marks nothing. */
        searchQuery: SearchQuery | null;
        /** Receives the new value, with the same id. Changes with the same visit are one undo step. */
        onChange: (newValue: JsonValue, visit?: number) => void;
        onOpenSettings: () => void;
        /** Visit that added the item. Filling it in is then part of the same undo step. */
        addVisit?: number;
        /** Box that renames the field. The label shows without it. */
        nameBox?: Snippet;
        /** Buttons at the end of the row. */
        actions?: Snippet;
    }

    let {
        label,
        isRequired = false,
        isItem,
        value,
        isMissing = false,
        isDefault,
        isExtra = false,
        isRepeated = false,
        isLocked,
        isRemembered = false,
        type,
        shape,
        repeatMessage,
        isSelected,
        searchQuery,
        onChange,
        onOpenSettings,
        addVisit,
        nameBox,
        actions,
    }: Props = $props();

    const boxId = $derived(`value-${value.id}`);
</script>

<!-- all parts are on the first line of a tall text box -->
<!-- reaches past the text on both sides, so the hover color does not touch it. On the left it goes on to the drag handle -->
<div
    class={[
        "hover:bg-accent -mx-3.5 grid grid-cols-[170px_minmax(0,1fr)_auto] items-start gap-2.5 rounded-r-sm px-3.5 py-1",
        isSelected && "bg-muted",
    ]}
>
    {#if nameBox}
        <!-- the box border and padding stay left of the text column. A long name covers the value while in use -->
        <div
            class="group/name relative -ml-2 flex items-center gap-1.5 has-[input:focus]:z-10 has-[input:focus]:w-max has-[input:focus]:max-w-[100cqw] has-[input:focus]:min-w-[calc(100%+8px)]"
        >
            <label for={boxId} class="sr-only">{isRequired ? `${label}, required` : label}</label>
            <div class={["min-w-0 group-has-[input:focus]/name:flex-1", !isExtra && "flex-1"]}>
                {@render nameBox()}
            </div>
            {#if isExtra}
                <div class="shrink-0 group-has-[input:focus]/name:hidden">
                    <ExtraMark />
                </div>
            {/if}
        </div>
    {:else}
        <div class="flex min-h-7 items-center gap-1.5">
            <label
                for={boxId}
                class={[
                    "flex",
                    isItem || isMissing ? "text-muted-foreground" : "text-accent-foreground",
                    !isItem && "font-semibold",
                ]}
            >
                <span class={["wrap-anywhere", isRepeated && "text-destructive underline"]}>
                    <MarkedKey text={label} searchQuery={isItem ? null : searchQuery} />
                </span>
                {#if isRequired}
                    <RequiredMark />
                {/if}
            </label>
            {#if isExtra}
                <ExtraMark />
            {/if}
        </div>
    {/if}
    <ValueBox
        id={boxId}
        {label}
        subject={isItem ? `Item ${label}` : label}
        {value}
        {isMissing}
        {isDefault}
        {type}
        {shape}
        {repeatMessage}
        {isLocked}
        {isRemembered}
        {addVisit}
        isMarked={isValueFound(value, searchQuery)}
        {onChange}
        onOpenSettings={isLocked ? undefined : onOpenSettings}
    />
    {@render actions?.()}
</div>
