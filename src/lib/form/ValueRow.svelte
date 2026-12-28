<script lang="ts">
    import type { Snippet } from "svelte";
    import Checkbox from "../controls/Checkbox.svelte";
    import { replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { TextType } from "../document/shape";
    import type { BooleanValue, JsonValue, NullValue, NumberValue, TextValue } from "../document/value";
    import ColorBox from "./ColorBox.svelte";
    import DateTimeBox from "./DateTimeBox.svelte";
    import NumberBox from "./NumberBox.svelte";
    import TextBox from "./TextBox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        label: string;
        /** Whether the value is an item. Its label is then a plain number. */
        isItem: boolean;
        value: TextValue | NumberValue | BooleanValue | NullValue;
        /** Undefined for a plain text and for any other value. */
        textType?: TextType;
        isSelected: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Visit that added the item. Filling it in is then part of the same undo step. */
        addVisit?: number;
        /** Box that renames the field. The label shows without it. */
        nameBox?: Snippet;
        /** Buttons at the end of the row. */
        actions?: Snippet;
    }

    let { label, isItem, value, textType, isSelected, onEdit, addVisit, nameBox, actions }: Props = $props();

    let visit = 0;
    let isNumberVisited = $state(false);

    const boxId = $derived(`value-${value.id}`);
    // a cleared number is null, its box stays until the user leaves
    const isNumber = $derived(value.kind === "number" || (value.kind === "null" && isNumberVisited));

    function startVisit(): void {
        visit = addVisit ?? buildVisit();
        isNumberVisited = isNumber;
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isNumberVisited = false; // still active when only the window lost the focus
        }
    }

    function replace(newValue: JsonValue, editVisit?: number): void {
        onEdit((document) => replaceValue(document, value.id, newValue), editVisit);
    }

    function replaceText(text: string): void {
        replace({ kind: "text", id: value.id, text }, visit);
    }

    function replaceNumber(text: string): void {
        const { id } = value;
        replace(text === "" ? { kind: "null", id } : { kind: "number", id, text }, visit);
    }
</script>

<!-- reaches past the text on both sides, so the hover color does not touch it -->
<div
    class={[
        "hover:bg-accent -mx-3.5 grid grid-cols-[170px_minmax(0,1fr)_auto] gap-2.5 rounded-sm px-3.5 py-1",
        isSelected && "bg-muted",
    ]}
>
    {#if nameBox}
        <!-- the box border and padding stay left of the text column. A long name covers the value while in use -->
        <div
            class="relative -ml-2 focus-within:z-10 focus-within:w-max focus-within:max-w-[100cqw] focus-within:min-w-[calc(100%+8px)]"
        >
            <label for={boxId} class="sr-only">{label}</label>
            {@render nameBox()}
        </div>
    {:else}
        <label
            for={boxId}
            class={[
                "flex min-h-7 items-center self-start wrap-anywhere",
                isItem ? "text-muted-foreground" : "text-accent-foreground font-semibold",
            ]}
        >
            {label}
        </label>
    {/if}
    <div class="grid min-h-7 content-center gap-1" onfocusin={startVisit} onfocusout={endVisit}>
        {#if isNumber}
            <NumberBox id={boxId} {label} text={value.kind === "number" ? value.text : ""} onInput={replaceNumber} />
        {:else if value.kind === "text" && textType === "dateTime"}
            <DateTimeBox id={boxId} {label} text={value.text} onInput={replaceText} />
        {:else if value.kind === "text" && textType === "color"}
            <ColorBox id={boxId} {label} text={value.text} onInput={replaceText} />
        {:else if value.kind === "text"}
            <TextBox id={boxId} text={value.text} isMultiline={textType === "multiline"} onInput={replaceText} />
        {:else if value.kind === "boolean"}
            <Checkbox
                id={boxId}
                checked={value.isTrue}
                onchange={(event) => replace({ kind: "boolean", id: value.id, isTrue: event.currentTarget.checked })}
            />
        {:else if value.kind === "null"}
            <!-- in line with the text inside the boxes -->
            <span class="text-muted-foreground border border-transparent px-1.75 font-mono">null</span>
        {/if}
    </div>
    {@render actions?.()}
</div>
