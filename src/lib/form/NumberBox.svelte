<script lang="ts">
    import Input from "../controls/Input.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Fix } from "../controls/ValidationMessage.svelte";
    import { isNumberText } from "../document/json";
    import { calculateOnce } from "../formula/calculate-once";
    import { writeResult } from "../formula/calculation";
    import type { FormulaResult } from "../formula/calculation";
    import type { FindFieldValue, UnusableValue } from "../formula/field-value";
    import { SELF_WORD } from "../formula/tokens";

    interface Props {
        id: string;
        /** Name of the value, for the message. */
        label: string;
        /** Name that a calculation in the box can use for the number, beside `self`. The label by default. */
        name?: string;
        /** Gives the fields that a calculation can use. Undefined when it can only use the number itself. */
        findOtherValue?: FindFieldValue;
        /** Number as written in the file. Empty for a cleared box. */
        text: string;
        /** Whether the box is for several numbers that differ. Its text is then empty. */
        isMixed?: boolean;
        /** Text in a cleared box. */
        placeholder?: string;
        /** Whether the number cannot be changed, as for the result of a formula. */
        isReadOnly?: boolean;
        /** Whether an empty box is an answer. Otherwise the number comes back once the box is left. */
        canClear?: boolean;
        /** What is wrong with the number. Null when nothing is. */
        problem?: string | null;
        /** Closest number without the problem, empty for none. The message then offers it. */
        nearestNumber?: string;
        class?: string;
        /** Class of the message. */
        messageClass?: string;
        /** Receives a JSON number, or an empty text. */
        onInput: (text: string) => void;
        /** Bring back what was there before the typing. The box gives the old text to `onInput` by default. */
        onRestore?: () => void;
        /** Receives the offered number once the user takes it. */
        onFix?: (text: string) => void;
    }

    const DIFFERENT_NUMBERS: UnusableValue = {
        kind: "unusable",
        message: `'${SELF_WORD}' must be the same number in every selected row.`,
    };
    // "-", "1." and "1e" are on the way to a number
    const NUMBER_START = /^-?(?:(?:0|[1-9]\d*)(?:\.\d*)?(?:[eE][+-]?\d*)?)?$/;

    let {
        id,
        label,
        name = label,
        findOtherValue,
        text,
        isMixed = false,
        placeholder = "Empty",
        isReadOnly = false,
        canClear = true,
        problem = null,
        nearestNumber,
        class: className,
        messageClass,
        onInput,
        onRestore,
        onFix,
    }: Props = $props();

    // typed text that is not a number, shown until the value changes or the box is left
    let draft = $state.raw<{ typed: string; oldText: string } | null>(null);
    let refusedText = $state.raw<string | null>(null); // calculation with a mistake that the user tried to keep
    // number in the box before the user typed the current one. `12` in `12 * self` must not become the value
    let replaced: { text: string; typedText: string } | null = null;

    const shownText = $derived(draft !== null && draft.oldText === text ? draft.typed : text);
    const isNumberStart = $derived(shownText === text || NUMBER_START.test(shownText));
    const result = $derived.by(() => {
        if (isNumberStart) {
            return null;
        }
        const number = text === "" ? null : Number(text);
        return calculateOnce(shownText, isMixed ? DIFFERENT_NUMBERS : number, name, findOtherValue);
    });
    const message = $derived.by(() => {
        if (result === null) {
            return problem;
        }
        return result.kind === "mistakes" && refusedText === shownText ? result.mistakes[0].message : null;
    });
    const hint = $derived.by(() => {
        if (result === null) {
            return undefined;
        }
        return result.kind === "number"
            ? `= ${result.number} (press Enter to keep)`
            : `Type a number or a calculation, such as ${isMixed ? "3" : SELF_WORD} * 2.`;
    });

    const fix = $derived.by((): Fix | undefined => {
        if (!isNumberStart || nearestNumber === undefined) {
            return undefined;
        }
        return { label: `Set to ${nearestNumber || "blank"}`, onSelect: () => takeNearest(nearestNumber) };
    });

    function takeNearest(number: string): void {
        document.getElementById(id)?.focus(); // before the button is gone
        onFix?.(number);
    }

    function update(typed: string): void {
        const trimmed = typed.trim(); // pasted spaces
        const startText = replaced?.typedText === text ? replaced.text : text;
        if ((trimmed === "" && canClear) || isNumberText(trimmed)) {
            draft = null;
            replaced = { text: startText, typedText: trimmed };
            onInput(trimmed);
            return;
        }
        if (NUMBER_START.test(typed) || text === startText) {
            draft = { typed, oldText: text };
            return;
        }
        // a calculation changes nothing until it is kept
        if (onRestore === undefined) {
            onInput(startText);
        } else {
            onRestore();
        }
        draft = { typed, oldText: startText };
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
            replaced = null;
        }
    }

    function runKey(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        if (result !== null && (event.key === "Enter" || event.key === "Tab")) {
            keepResult(event, result);
            return;
        }
        undoDraft(event);
    }

    // Tab leaves the box in any case, and a mistake then brings the old number back
    function keepResult(event: KeyboardEvent, shownResult: FormulaResult): void {
        if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation(); // in the last item of a list, it would add another one
        }
        if (shownResult.kind === "mistakes") {
            refusedText = shownText;
            return;
        }
        draft = null;
        replaced = null;
        onInput(writeResult(shownResult));
    }

    // a draft is not in the document, so the undo of the app would skip it and change another value
    function undoDraft(event: KeyboardEvent): void {
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (!isUndo || shownText === text) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        draft = null;
    }
</script>

<ValidationMessage id={`${id}-message`} text={message} {hint} {fix} class={className} {messageClass}>
    <Input
        {id}
        inputmode="decimal"
        autocomplete="off"
        class={isReadOnly ? "border-transparent bg-transparent" : undefined}
        readonly={isReadOnly}
        {placeholder}
        value={shownText}
        aria-invalid={message !== null}
        aria-describedby={message === null && hint === undefined ? undefined : `${id}-message`}
        oninput={(event) => update(event.currentTarget.value)}
        onblur={dropDraft}
        onkeydown={runKey}
    />
</ValidationMessage>
