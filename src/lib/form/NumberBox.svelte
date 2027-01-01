<script lang="ts">
    import Input from "../controls/Input.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Fix } from "../controls/ValidationMessage.svelte";
    import { isNumberText } from "../document/json";

    interface Props {
        id: string;
        /** Name of the value, for the message. */
        label: string;
        /** Number as written in the file. Empty for a cleared box. */
        text: string;
        /** Text in a cleared box. */
        placeholder?: string;
        /** Whether the number cannot be changed, as for the result of a formula. */
        isReadOnly?: boolean;
        /** Whether an empty box is an answer. Otherwise the number comes back once the box is left. */
        canClear?: boolean;
        /** What is wrong with the number. Null when nothing is. */
        problem?: string | null;
        /** Closest number without the problem. The message then offers it. */
        nearestNumber?: string;
        class?: string;
        /** Class of the message. */
        messageClass?: string;
        /** Receives a JSON number, or an empty text. */
        onInput: (text: string) => void;
        /** Receives the offered number once the user takes it. */
        onFix?: (text: string) => void;
    }

    // "-", "1." and "1e" are on the way to a number
    const NUMBER_START = /^-?(?:(?:0|[1-9]\d*)(?:\.\d*)?(?:[eE][+-]?\d*)?)?$/;

    let {
        id,
        label,
        text,
        placeholder = "Empty",
        isReadOnly = false,
        canClear = true,
        problem = null,
        nearestNumber,
        class: className,
        messageClass,
        onInput,
        onFix,
    }: Props = $props();

    // typed text that is not a number, shown until the value changes or the box is left
    let draft = $state.raw<{ typed: string; oldText: string } | null>(null);

    const shownText = $derived(draft !== null && draft.oldText === text ? draft.typed : text);
    const isNumberStart = $derived(shownText === text || NUMBER_START.test(shownText));
    const message = $derived(isNumberStart ? problem : `${label} must be a number, such as 12 or -0.5.`);

    const fix = $derived.by((): Fix | undefined => {
        if (!isNumberStart || nearestNumber === undefined) {
            return undefined;
        }
        return { label: `Set to ${nearestNumber}`, onSelect: () => takeNearest(nearestNumber) };
    });

    function takeNearest(number: string): void {
        document.getElementById(id)?.focus(); // before the button is gone
        onFix?.(number);
    }

    function update(typed: string): void {
        const trimmed = typed.trim(); // pasted spaces
        if ((trimmed === "" && canClear) || isNumberText(trimmed)) {
            draft = null;
            onInput(trimmed);
            return;
        }
        draft = { typed, oldText: text };
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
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

<ValidationMessage id={`${id}-message`} text={message} {fix} class={className} {messageClass}>
    <Input
        {id}
        inputmode="decimal"
        autocomplete="off"
        class={isReadOnly ? "border-transparent bg-transparent" : undefined}
        readonly={isReadOnly}
        {placeholder}
        value={shownText}
        aria-invalid={message !== null}
        aria-describedby={message === null ? undefined : `${id}-message`}
        oninput={(event) => update(event.currentTarget.value)}
        onblur={dropDraft}
        onkeydown={undoDraft}
    />
</ValidationMessage>
