<script lang="ts">
    import CalendarIcon from "@lucide/svelte/icons/calendar";
    import ClockIcon from "@lucide/svelte/icons/clock";
    import XIcon from "@lucide/svelte/icons/x";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";
    import Button from "../controls/Button.svelte";
    import PickerBox from "./PickerBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        part: "date" | "time";
        /** Date or time as in the file. Empty without one. */
        text: string;
        placeholder: string;
        /** What is wrong with a text that cannot become a date or time. */
        message: string;
        /** Text to save for a typed one. Null while it is unfinished or wrong. */
        complete: (typed: string) => string | null;
        /** Whether more typing can finish the text. */
        isStart: (typed: string) => boolean;
        class?: string;
        /** Receives a whole date or time, or an empty text. */
        onInput: (text: string) => void;
        onRemove: () => void;
        /** Receives true when the focus comes into the box or its picker, and false when it leaves both. */
        onUseChange: (isInUse: boolean) => void;
        /** Controls inside the box, before the button of the picker. */
        controls?: Snippet;
        /** Content of the pop-up below the box. Receives a function that closes it. */
        picker: Snippet<[() => void]>;
        /** Class of the pop-up. */
        pickerClass: string;
        /** Runs when the focus has to go into the open picker. */
        onPickerFocus: () => void;
    }

    let {
        id,
        label,
        part,
        text,
        placeholder,
        message,
        complete,
        isStart,
        class: className,
        onInput,
        onRemove,
        onUseChange,
        controls,
        picker,
        pickerClass,
        onPickerFocus,
    }: Props = $props();

    let pickerBox = $state<PickerBox>();

    // typed text, shown until the value changes elsewhere or the focus leaves. 14:30 is saved as 14:30:00
    let draft = $state.raw<{ typed: string; savedText: string } | null>(null);

    const typed = $derived(draft !== null && draft.savedText === text ? draft.typed : null);
    const isUnsaved = $derived(typed !== null && complete(typed) !== text);
    const isWrong = $derived(typed !== null && isUnsaved && !isStart(typed.trim()));

    /** Put the cursor in the box and open the picker below it. */
    export function open(): void {
        pickerBox?.open();
    }

    function update(newTyped: string): void {
        const newText = complete(newTyped) ?? text;
        draft = { typed: newTyped, savedText: newText };
        if (newText !== text) {
            onInput(newText);
        }
    }

    // a finished text then shows as saved. An unfinished one stays while a control of the box is used
    function leaveText(): void {
        if (draft !== null && complete(draft.typed) === draft.savedText) {
            draft = null;
        }
    }

    function runKey(event: KeyboardEvent): void {
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (!isUnsaved || (!isUndo && event.key !== "Enter")) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        // an unsaved draft is not in the document, so the undo of the app would change another value
        draft = isUndo ? null : draft;
    }
</script>

<div class={twMerge("grid max-w-full content-start gap-1", className)}>
    <PickerBox
        bind:this={pickerBox}
        {id}
        {label}
        noun={part}
        text={typed ?? text}
        {placeholder}
        messageId={isWrong ? `${id}-message` : undefined}
        onInput={update}
        onTextBlur={leaveText}
        onTextKey={runKey}
        onBoxLeave={() => (draft = null)}
        {onUseChange}
        controlsBefore={controls}
        {picker}
        {pickerClass}
        {onPickerFocus}
    >
        {#snippet icon()}
            {#if part === "date"}
                <CalendarIcon />
            {:else}
                <ClockIcon />
            {/if}
        {/snippet}
        {#snippet controlsAfter()}
            <Button
                variant="ghost"
                class="text-muted-foreground size-6 p-0"
                title={`Remove the ${part}`}
                aria-label={`Remove the ${part}`}
                tabindex={-1}
                onclick={onRemove}
            >
                <XIcon />
            </Button>
        {/snippet}
    </PickerBox>
    {#if isWrong}
        <p
            id={`${id}-message`}
            role="alert"
            class="border-destructive bg-destructive/10 w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
        >
            {message}
        </p>
    {/if}
</div>
