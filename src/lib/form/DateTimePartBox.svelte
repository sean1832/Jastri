<script lang="ts">
    import XIcon from "@lucide/svelte/icons/x";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";

    interface Props {
        id: string;
        /** Name of the box, for screen readers. */
        label: string;
        /** Date or time as in the file. Empty without one. */
        text: string;
        placeholder: string;
        /** What is wrong with a text that cannot become a date or time. */
        message: string;
        removeLabel: string;
        /** Text to save for a typed one. Null while it is unfinished or wrong. */
        complete: (typed: string) => string | null;
        /** Whether more typing can finish the text. */
        isStart: (typed: string) => boolean;
        /** Element around the input and its controls. */
        box?: HTMLElement;
        class?: string;
        /** Receives a whole date or time, or an empty text. */
        onInput: (text: string) => void;
        onRemove: () => void;
        /** Receives true when the focus comes in, and false when it leaves. */
        onUseChange: (isInUse: boolean) => void;
        /** Keys pressed in the text that the box does not take itself. */
        onKey?: (event: KeyboardEvent) => void;
        /** Controls inside the box, before the remove button. */
        controls?: Snippet;
    }

    let {
        id,
        label,
        text,
        placeholder,
        message,
        removeLabel,
        complete,
        isStart,
        box = $bindable(),
        class: className,
        onInput,
        onRemove,
        onUseChange,
        onKey,
        controls: partControls,
    }: Props = $props();

    // typed text, shown until the value changes elsewhere or the focus leaves. 14:30 is saved as 14:30:00
    let draft = $state.raw<{ typed: string; savedText: string } | null>(null);

    const typed = $derived(draft !== null && draft.savedText === text ? draft.typed : null);
    const isUnsaved = $derived(typed !== null && complete(typed) !== text);
    const isWrong = $derived(typed !== null && isUnsaved && !isStart(typed.trim()));

    function update(newTyped: string): void {
        const newText = complete(newTyped) ?? text;
        draft = { typed: newTyped, savedText: newText };
        if (newText !== text) {
            onInput(newText);
        }
    }

    function leave(event: FocusEvent): void {
        const isWindowLeft = document.activeElement === event.target;
        const isInside = event.relatedTarget instanceof Node && box?.contains(event.relatedTarget);
        if (isWindowLeft || isInside) {
            return;
        }
        draft = null;
        onUseChange(false);
    }

    // a finished text then shows as saved. An unfinished one stays while a control of the box is used
    function leaveText(): void {
        if (draft !== null && complete(draft.typed) === draft.savedText) {
            draft = null;
        }
    }

    function runKey(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (isUnsaved && (isUndo || event.key === "Enter")) {
            event.preventDefault();
            event.stopPropagation();
            // an unsaved draft is not in the document, so the undo of the app would change another value
            draft = isUndo ? null : draft;
            return;
        }
        onKey?.(event);
    }
</script>

<div class={twMerge("grid max-w-full content-start gap-1", className)}>
    <div bind:this={box} role="presentation" onfocusin={() => onUseChange(true)} onfocusout={leave}>
        <Input
            {id}
            autocomplete="off"
            {placeholder}
            value={typed ?? text}
            aria-label={label}
            aria-invalid={isWrong}
            aria-describedby={isWrong ? `${id}-message` : undefined}
            oninput={(event) => update(event.currentTarget.value)}
            onblur={leaveText}
            onkeydown={runKey}
        >
            {#snippet controls()}
                {@render partControls?.()}
                <Button
                    variant="ghost"
                    class="text-muted-foreground size-6 p-0"
                    title={removeLabel}
                    aria-label={removeLabel}
                    tabindex={-1}
                    onclick={onRemove}
                >
                    <XIcon />
                </Button>
            {/snippet}
        </Input>
    </div>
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
