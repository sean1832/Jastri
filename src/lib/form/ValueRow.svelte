<script lang="ts">
    import type { Snippet } from "svelte";
    import Checkbox from "../controls/Checkbox.svelte";
    import Slider from "../controls/Slider.svelte";
    import { checkChoice, checkNumber } from "../document/checks";
    import { replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Shape } from "../document/shape";
    import type { BooleanValue, JsonValue, NullValue, NumberValue, TextValue } from "../document/value";
    import ChoiceBox from "./ChoiceBox.svelte";
    import ColorBox from "./ColorBox.svelte";
    import DateTimeBox from "./DateTimeBox.svelte";
    import type { FieldType } from "./field-types";
    import NumberBox from "./NumberBox.svelte";
    import { findSliderRange } from "./slider-range";
    import TextBox from "./TextBox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        label: string;
        /** Whether the value is an item. Its label is then a plain number. */
        isItem: boolean;
        value: TextValue | NumberValue | BooleanValue | NullValue;
        /** Number for a cleared number, which is a null. */
        type: FieldType;
        /** Settings of the value. */
        shape: Shape;
        isSelected: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        onOpenSettings: () => void;
        /** Visit that added the item. Filling it in is then part of the same undo step. */
        addVisit?: number;
        /** Box that renames the field. The label shows without it. */
        nameBox?: Snippet;
        /** Buttons at the end of the row. */
        actions?: Snippet;
    }

    let { label, isItem, value, type, shape, isSelected, onEdit, onOpenSettings, addVisit, nameBox, actions }: Props =
        $props();

    let visit = 0;
    let isNumberVisited = $state(false);

    const boxId = $derived(`value-${value.id}`);
    const sliderRange = $derived(shape.isSlider ? findSliderRange(shape) : null);
    const subject = $derived(isItem ? `Item ${label}` : label);
    const problem = $derived(checkNumber(value, shape, subject) ?? checkChoice(value, shape, subject));
    // a cleared number without limits is null, its box stays until the user leaves
    const isNumber = $derived(type === "number" || (type === "null" && isNumberVisited));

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
            <div class="flex items-center gap-3">
                <NumberBox
                    id={boxId}
                    class={sliderRange === null ? "w-full" : "w-24 shrink-0"}
                    messageClass={sliderRange === null ? undefined : "max-w-[min(20rem,50cqw)]"}
                    {label}
                    text={value.kind === "number" ? value.text : ""}
                    problem={problem?.message}
                    nearestNumber={problem?.nearestNumber}
                    onInput={replaceNumber}
                    onFix={(text) => replace({ kind: "number", id: value.id, text })}
                />
                {#if sliderRange !== null}
                    <!-- a cleared number shows at the min. Every drag is an undo step of its own -->
                    <Slider
                        id={`${boxId}-slider`}
                        label={`${label}, slider`}
                        {...sliderRange}
                        value={Number(value.kind === "number" ? value.text : sliderRange.minimum)}
                        onDragStart={startVisit}
                        onInput={replaceNumber}
                    />
                {/if}
            </div>
        {:else if value.kind === "text" && type === "dateTime"}
            <DateTimeBox id={boxId} {label} text={value.text} onInput={replaceText} />
        {:else if value.kind === "text" && type === "color"}
            <ColorBox id={boxId} {label} text={value.text} onInput={replaceText} />
        {:else if value.kind === "text" && type === "choice"}
            <ChoiceBox
                id={boxId}
                {label}
                text={value.text}
                options={shape.options}
                problem={problem?.message ?? null}
                onInput={replaceText}
                {onOpenSettings}
            />
        {:else if value.kind === "text"}
            <TextBox id={boxId} text={value.text} isMultiline={type === "multiline"} onInput={replaceText} />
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
