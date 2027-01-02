<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
    import Input from "../controls/Input.svelte";
    import Select from "../controls/Select.svelte";
    import type { SelectItem } from "../controls/Select.svelte";
    import Slider from "../controls/Slider.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Fix } from "../controls/ValidationMessage.svelte";
    import { checkRequired, checkValue } from "../document/checks";
    import { buildResult } from "../document/results";
    import type { ResultProblem } from "../document/results";
    import type { Shape } from "../document/shape";
    import type { JsonValue, PrimitiveValue } from "../document/value";
    import { writeResult } from "../formula/calculation";
    import type { FindFieldValue } from "../formula/field-value";
    import ChoiceBox from "./ChoiceBox.svelte";
    import ColorBox from "./ColorBox.svelte";
    import DateTimeBox from "./DateTimeBox.svelte";
    import { getFieldType } from "./field-types";
    import type { FieldType } from "./field-types";
    import FilePathBox from "./FilePathBox.svelte";
    import NumberBox from "./NumberBox.svelte";
    import IdentifierBox from "./IdentifierBox.svelte";
    import { MIXED_TEXT } from "./shared-settings";
    import { findSliderRange } from "./slider-range";
    import type { SystemAccess } from "./system-access";
    import TextBox from "./TextBox.svelte";
    import UrlBox from "./UrlBox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** What a message calls the value. The label by default. */
        subject?: string;
        value: PrimitiveValue;
        /** Whether the value is not in the file, as for a field that an item lacks. The box is then empty. */
        isMissing?: boolean;
        /** Whether the box is for several values that differ. It is then empty until the user gives them one. */
        isMixed?: boolean;
        /** Whether the value is a default of a template. */
        isDefault?: boolean;
        /** Number for a cleared number, which is a null. */
        type: FieldType;
        /** Settings of the value. */
        shape: Shape;
        /** Formula that gives the value, which is then read-only. Undefined for a value that the user fills in. */
        formula?: string;
        /** Gives the fields beside the value, for a calculation in a number box. Undefined for a value without any. */
        findOtherValue?: FindFieldValue;
        /** What is wrong with the formula or its result. Undefined when nothing is. */
        resultProblem?: ResultProblem;
        /** Message for a value that another item of the list has too. Undefined for none. */
        repeatMessage?: string;
        /** Visit that added the item. Filling it in is then part of the same undo step. */
        addVisit?: number;
        /** Whether the value contains the searched text. */
        isMarked?: boolean;
        /** Whether the value keeps its type. A number that would be a null without its text then cannot be cleared. */
        isLocked?: boolean;
        /** Whether a template remembers the field. A cleared number then leaves the file, and is no null. */
        isRemembered?: boolean;
        /** Whether the value shows as the file has it, without a picker, a button, or a slider. A boolean has a list. */
        isRaw?: boolean;
        /** Receives the new value, with the same id. Changes with the same visit are one undo step. */
        onChange: (newValue: JsonValue, visit?: number) => void;
        /** Take back the changes of a visit. Needed when the box is for several values, as they may have differed. */
        onRestore?: (visit: number) => void;
        /** Open the settings, where the options of a choice and the formula are. Neither offers it without. */
        onOpenSettings?: () => void;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
    }

    const BOOLEAN_ITEMS: readonly SelectItem[] = [
        { value: "true", label: "true" },
        { value: "false", label: "false" },
    ];

    let {
        id: boxId,
        label,
        subject = label,
        value,
        isMissing = false,
        isMixed = false,
        isDefault = false,
        type,
        shape,
        formula,
        findOtherValue,
        resultProblem,
        repeatMessage,
        isLocked = false,
        isRemembered = false,
        isRaw = false,
        addVisit,
        isMarked = false,
        onChange,
        onRestore,
        onOpenSettings,
        systemAccess,
    }: Props = $props();

    let visit = 0;
    let isNumberVisited = $state(false);

    const hasSlider = $derived(shape.isSlider && !isRaw && formula === undefined);
    const sliderRange = $derived(hasSlider ? findSliderRange(shape) : null);
    const problem = $derived.by(() => {
        if (resultProblem !== undefined) {
            return resultProblem;
        }
        if (isMixed) {
            return null; // each row shows its own
        }
        return isMissing ? checkRequired(undefined, shape, subject) : checkValue(value, shape, subject);
    });
    // another number than the result would only be a new problem
    const nearestNumber = $derived.by(() => {
        if (formula === undefined) {
            return problem?.nearestNumber;
        }
        const result = resultProblem?.result;
        if (result?.kind === "blank") {
            return "";
        }
        return result?.kind === "number" ? writeResult(result) : undefined;
    });
    const resultFix = $derived.by((): Fix | undefined => {
        const result = resultProblem?.result;
        if (result === undefined) {
            return undefined;
        }
        return { label: `Set to ${writeResult(result)}`, onSelect: () => onChange(buildResult(result, value.id)) };
    });
    const hasFormulaBeside = $derived(formula !== undefined && !isRaw);
    const isShort = $derived(sliderRange !== null || hasFormulaBeside);
    const messageClass = $derived(isShort ? "max-w-[min(20rem,50cqw)]" : undefined);
    const message = $derived(problem?.message ?? repeatMessage ?? null);
    const messageId = $derived(message === null ? undefined : `${boxId}-message`);
    const placeholder = $derived.by(() => {
        if (isMixed) {
            return MIXED_TEXT;
        }
        if (type === "identifier" && isDefault) {
            return "Auto-generated"; // one in a template would be the same in every copy
        }
        return isMissing ? "Not set" : "Empty";
    });
    const numberText = $derived(value.kind === "number" && !isMissing && !isMixed ? value.text : "");
    const isTrue = $derived(value.kind === "boolean" && value.isTrue);
    const isBlankResult = $derived(value.kind === "null" && formula !== undefined);
    // a cleared number without limits is null, its box stays until the user leaves
    const isNumber = $derived(type === "number" || (type === "null" && isNumberVisited));

    const canClear = $derived(
        !isLocked || isRemembered || getFieldType({ kind: "null", id: value.id }, shape) === "number",
    );

    function startVisit(): void {
        visit = addVisit ?? buildVisit();
        isNumberVisited = isNumber;
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isNumberVisited = false; // still active when only the window lost the focus
        }
    }

    function replaceText(text: string): void {
        onChange({ kind: "text", id: value.id, text }, visit);
    }

    function fixNumber(text: string): void {
        const { id } = value;
        onChange(text === "" ? { kind: "null", id } : { kind: "number", id, text });
    }

    function replaceNumber(text: string): void {
        const { id } = value;
        if ((isMissing || isMixed) && text === "") {
            return; // only spaces typed
        }
        onChange(text === "" ? { kind: "null", id } : { kind: "number", id, text }, visit);
    }
</script>

{#snippet formulaBeside()}
    <button
        type="button"
        class="text-muted-foreground hover:text-foreground min-w-0 cursor-pointer truncate text-left font-mono disabled:cursor-default @max-[280px]:hidden"
        tabindex="-1"
        data-tooltip={formula}
        aria-label={`Formula of ${label}`}
        disabled={onOpenSettings === undefined}
        onclick={onOpenSettings}
    >
        = {formula}
    </button>
{/snippet}

<!-- the letters inside a box cannot be marked, so a found value changes the colors of its whole box -->
<div
    class={[
        "grid min-h-7 grid-cols-1 content-center gap-1",
        isMarked && [
            "[--color-box:var(--color-accent)] [--color-input:var(--color-mark)]",
            "[--color-checkbox-border:var(--color-mark)] [--color-checkbox:var(--color-accent)]",
        ],
    ]}
    onfocusin={startVisit}
    onfocusout={endVisit}
>
    {#if isNumber}
        <div class="flex items-center gap-3">
            <NumberBox
                id={boxId}
                class={isShort ? "w-24 shrink-0 @max-[280px]:w-full @max-[280px]:shrink" : "w-full"}
                {messageClass}
                {label}
                name={subject}
                {findOtherValue}
                text={numberText}
                {isMixed}
                {placeholder}
                isReadOnly={formula !== undefined}
                {canClear}
                problem={message}
                {nearestNumber}
                onInput={replaceNumber}
                onRestore={onRestore && (() => onRestore(visit))}
                onFix={fixNumber}
            />
            {#if sliderRange !== null}
                <!-- a cleared number shows at the min. Every drag is an undo step of its own -->
                <!-- a narrow form has no room for it -->
                <div class="contents @max-[280px]:hidden">
                    <Slider
                        id={`${boxId}-slider`}
                        label={`${label}, slider`}
                        {...sliderRange}
                        value={Number(numberText || sliderRange.minimum)}
                        onDragStart={startVisit}
                        onInput={replaceNumber}
                    />
                </div>
            {/if}
            {#if hasFormulaBeside}
                {@render formulaBeside()}
            {/if}
        </div>
    {:else if value.kind === "text" && isRaw && type !== "choice"}
        <ValidationMessage id={`${boxId}-message`} text={message}>
            <TextBox
                id={boxId}
                text={value.text}
                {placeholder}
                isMultiline={type === "multiline"}
                hasSpellCheck={type === "text" || type === "multiline"}
                {messageId}
                onInput={replaceText}
            />
        </ValidationMessage>
    {:else if value.kind === "text" && type === "dateTime"}
        <DateTimeBox id={boxId} {label} text={value.text} problem={message} onInput={replaceText} />
    {:else if value.kind === "text" && type === "color"}
        <ColorBox
            id={boxId}
            {label}
            text={value.text}
            problem={message}
            onInput={replaceText}
            onPickScreenColor={systemAccess.pickScreenColor}
        />
    {:else if value.kind === "text" && type === "url"}
        <UrlBox
            id={boxId}
            {label}
            text={value.text}
            {placeholder}
            problem={message}
            onInput={replaceText}
            onOpenWebPage={systemAccess.openWebPage}
        />
    {:else if value.kind === "text" && type === "filePath"}
        <FilePathBox
            id={boxId}
            {label}
            text={value.text}
            {placeholder}
            pathStyle={shape}
            problem={message}
            files={systemAccess.files}
            folder={systemAccess.folder}
            onInput={replaceText}
        />
    {:else if value.kind === "text" && type === "choice"}
        <ChoiceBox
            id={boxId}
            {label}
            text={value.text}
            {placeholder}
            options={shape.options}
            problem={message}
            onInput={replaceText}
            {onOpenSettings}
        />
    {:else if value.kind === "text" && type === "identifier"}
        <IdentifierBox
            id={boxId}
            {label}
            text={value.text}
            identifierStyle={shape}
            {placeholder}
            hasNewButton={!isDefault}
            problem={message}
            onInput={replaceText}
        />
    {:else if value.kind === "text"}
        <ValidationMessage id={`${boxId}-message`} text={message}>
            <TextBox
                id={boxId}
                text={value.text}
                {placeholder}
                isMultiline={type === "multiline"}
                {messageId}
                onInput={replaceText}
            />
        </ValidationMessage>
    {:else if type === "boolean" && isRaw && formula !== undefined}
        <ValidationMessage id={`${boxId}-message`} text={message} fix={resultFix}>
            <Input
                id={boxId}
                class="border-transparent bg-transparent"
                readonly
                placeholder="Empty"
                value={isBlankResult ? "" : String(isTrue)}
                aria-invalid={message !== null}
                aria-describedby={messageId}
            />
        </ValidationMessage>
    {:else if value.kind === "boolean" && isRaw}
        <ValidationMessage id={`${boxId}-message`} text={message}>
            <Select
                id={boxId}
                {label}
                text={isMixed ? MIXED_TEXT : String(value.isTrue)}
                value={isMixed ? "" : String(value.isTrue)}
                groups={[BOOLEAN_ITEMS]}
                class={[
                    "bg-box h-7 w-full justify-between border pr-1.5 pl-1.75",
                    message === null ? "border-input" : "border-destructive",
                ].join(" ")}
                onSelect={(picked) => onChange({ kind: "boolean", id: value.id, isTrue: picked === "true" })}
            />
        </ValidationMessage>
    {:else if value.kind === "boolean" || (type === "boolean" && isBlankResult)}
        <div class="flex items-center gap-3">
            <ValidationMessage id={`${boxId}-message`} text={message} fix={resultFix} {messageClass}>
                <Checkbox
                    id={boxId}
                    checked={isTrue}
                    indeterminate={isMissing || isBlankResult}
                    isReadOnly={formula !== undefined}
                    data-tooltip={(isMissing || isBlankResult) && message === null ? "Not set" : undefined}
                    aria-invalid={message !== null}
                    aria-describedby={messageId}
                    onchange={(event) => {
                        onChange({ kind: "boolean", id: value.id, isTrue: event.currentTarget.checked });
                    }}
                />
            </ValidationMessage>
            {#if hasFormulaBeside}
                {@render formulaBeside()}
            {/if}
        </div>
    {:else if value.kind === "null"}
        <!-- in line with the text inside the boxes -->
        <ValidationMessage id={`${boxId}-message`} text={message}>
            <span
                class={[
                    "border border-transparent px-1.75 font-mono",
                    message === null ? "text-muted-foreground" : "text-destructive",
                ]}
            >
                <span class={[isMarked && "bg-mark text-mark-foreground rounded-xs"]}>null</span>
            </span>
        </ValidationMessage>
    {/if}
</div>
