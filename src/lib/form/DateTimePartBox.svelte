<script lang="ts">
    import CalendarIcon from "@lucide/svelte/icons/calendar";
    import ClockIcon from "@lucide/svelte/icons/clock";
    import XIcon from "@lucide/svelte/icons/x";
    import { Popover } from "bits-ui";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";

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
        /** Content of the pop-up below the box. Receives a function that saves a text, if given one, and closes it. */
        picker: Snippet<[(newText?: string) => void]>;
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
        controls: partControls,
        picker,
        pickerClass,
        onPickerFocus,
    }: Props = $props();

    let box = $state<HTMLElement>();
    let pickerButton = $state<HTMLElement>();
    let isOpen = $state(false);
    let isPickerFocused = false; // on opening, the cursor stays in the text otherwise

    // typed text, shown until the value changes elsewhere or the focus leaves. 14:30 is saved as 14:30:00
    let draft = $state.raw<{ typed: string; savedText: string } | null>(null);

    const typed = $derived(draft !== null && draft.savedText === text ? draft.typed : null);
    const isUnsaved = $derived(typed !== null && complete(typed) !== text);
    const isWrong = $derived(typed !== null && isUnsaved && !isStart(typed.trim()));

    /** Put the cursor in the box and open the picker below it. */
    export function open(): void {
        focusInput();
        isPickerFocused = false;
        isOpen = true;
    }

    function focusInput(): void {
        document.getElementById(id)?.focus();
    }

    function togglePicker(): void {
        focusInput(); // starts a visit, so the picks are their own undo step
        isPickerFocused = true;
        isOpen = !isOpen;
    }

    function leavePicker(newText?: string): void {
        focusInput();
        isOpen = false;
        if (newText !== undefined && newText !== text) {
            onInput(newText);
        }
    }

    function closePicker(): void {
        isOpen = false;
        if (!box?.contains(document.activeElement)) {
            onUseChange(false);
        }
    }

    function focusOnOpen(event: Event): void {
        event.preventDefault(); // would go to the first button
        if (isPickerFocused) {
            onPickerFocus();
        }
    }

    // the text can be typed while the picker is open, any other control of the box closes it
    function closeOnFocusOutside(event: FocusEvent): void {
        const { target } = event;
        if (!(target instanceof Element)) {
            return;
        }
        if (target.id !== id && !pickerButton?.contains(target)) {
            closePicker();
        }
    }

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
        if (!isOpen) {
            onUseChange(false); // the focus may be on its way into the picker otherwise
        }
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
        if (event.key === "Escape" && isOpen) {
            event.preventDefault();
            event.stopPropagation(); // the row would take the focus
            isOpen = false;
            return;
        }
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (event.key === "ArrowDown" && isPlain) {
            event.preventDefault(); // Alt+Down, the usual shortcut, moves the row
            goIntoPicker();
        }
    }

    function goIntoPicker(): void {
        if (isOpen) {
            onPickerFocus();
            return;
        }
        isPickerFocused = true;
        isOpen = true;
    }
</script>

<div class={twMerge("grid max-w-full content-start gap-1", className)}>
    <div bind:this={box} role="presentation" onfocusin={() => onUseChange(true)} onfocusout={leave}>
        <Input
            {id}
            autocomplete="off"
            {placeholder}
            value={typed ?? text}
            aria-label={`${label}, ${part}`}
            aria-invalid={isWrong}
            aria-describedby={isWrong ? `${id}-message` : undefined}
            oninput={(event) => update(event.currentTarget.value)}
            onblur={leaveText}
            onkeydown={runKey}
        >
            {#snippet controls()}
                {@render partControls?.()}
                <span bind:this={pickerButton} class="contents">
                    <Button
                        variant="ghost"
                        class="text-muted-foreground size-6 p-0"
                        title={`Pick a ${part}`}
                        aria-label={`Pick a ${part} for ${label}`}
                        aria-haspopup="dialog"
                        aria-expanded={isOpen}
                        tabindex={-1}
                        onclick={togglePicker}
                    >
                        {#if part === "date"}
                            <CalendarIcon />
                        {:else}
                            <ClockIcon />
                        {/if}
                    </Button>
                </span>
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
{#if isOpen && box}
    <Popover.Root open onOpenChange={(isStillOpen) => !isStillOpen && closePicker()}>
        <Popover.Portal>
            <!-- no focus trap, so the text can be typed while the picker is open -->
            <Popover.Content
                id={`${id}-picker`}
                customAnchor={box}
                align="start"
                sideOffset={4}
                collisionPadding={8}
                trapFocus={false}
                aria-label={`Pick a ${part} for ${label}`}
                onOpenAutoFocus={focusOnOpen}
                onCloseAutoFocus={(event) => event.preventDefault()}
                onEscapeKeydown={() => leavePicker()}
                onFocusOutside={closeOnFocusOutside}
                class={twMerge(
                    "bg-popover text-popover-foreground z-30 rounded-lg border p-1.5 shadow-lg outline-none",
                    pickerClass,
                )}
            >
                {@render picker(leavePicker)}
            </Popover.Content>
        </Popover.Portal>
    </Popover.Root>
{/if}
