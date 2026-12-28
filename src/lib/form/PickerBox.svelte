<script lang="ts">
    import { Popover } from "bits-ui";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** What the box holds, as shown to the user. */
        noun: "date" | "time" | "colour";
        text: string;
        placeholder: string;
        /** Id of the message that says what is wrong with the text. Undefined when nothing is. */
        messageId?: string;
        class?: string;
        onInput: (text: string) => void;
        onTextBlur?: () => void;
        /** Runs before the box takes a key pressed in the text. A prevented key goes no further. */
        onTextKey?: (event: KeyboardEvent) => void;
        /** Runs when the focus leaves the box, also into the picker. */
        onBoxLeave?: () => void;
        /** Receives true when the focus comes into the box or its picker, and false when it leaves both. */
        onUseChange: (isInUse: boolean) => void;
        /** Controls inside the box, before the button of the picker. */
        controlsBefore?: Snippet;
        /** Controls inside the box, after the button of the picker. */
        controlsAfter?: Snippet;
        /** Icon on the button of the picker. */
        icon: Snippet;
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
        noun,
        text,
        placeholder,
        messageId,
        class: className,
        onInput,
        onTextBlur,
        onTextKey,
        onBoxLeave,
        onUseChange,
        controlsBefore,
        controlsAfter,
        icon,
        picker,
        pickerClass,
        onPickerFocus,
    }: Props = $props();

    let box = $state<HTMLElement>();
    let pickerButton = $state<HTMLElement>();
    let isOpen = $state(false);
    let isPickerFocused = false; // on opening, the cursor stays in the text otherwise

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

    function leavePicker(): void {
        focusInput();
        isOpen = false;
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

    function leaveBox(event: FocusEvent): void {
        const isWindowLeft = document.activeElement === event.target;
        const isInside = event.relatedTarget instanceof Node && box?.contains(event.relatedTarget);
        if (isWindowLeft || isInside) {
            return;
        }
        onBoxLeave?.();
        if (!isOpen) {
            onUseChange(false); // the focus may be on its way into the picker otherwise
        }
    }

    function runKey(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        onTextKey?.(event);
        if (event.defaultPrevented) {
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

<div bind:this={box} role="presentation" class={className} onfocusin={() => onUseChange(true)} onfocusout={leaveBox}>
    <Input
        {id}
        autocomplete="off"
        spellcheck="false"
        {placeholder}
        value={text}
        aria-label={`${label}, ${noun}`}
        aria-invalid={messageId !== undefined}
        aria-describedby={messageId}
        oninput={(event) => onInput(event.currentTarget.value)}
        onblur={onTextBlur}
        onkeydown={runKey}
    >
        {#snippet controls()}
            {@render controlsBefore?.()}
            <span bind:this={pickerButton} class="contents">
                <Button
                    variant="ghost"
                    class="text-muted-foreground size-6 p-0"
                    title={`Pick a ${noun}`}
                    aria-label={`Pick a ${noun} for ${label}`}
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    tabindex={-1}
                    onclick={togglePicker}
                >
                    {@render icon()}
                </Button>
            </span>
            {@render controlsAfter?.()}
        {/snippet}
    </Input>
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
                aria-label={`Pick a ${noun} for ${label}`}
                onOpenAutoFocus={focusOnOpen}
                onCloseAutoFocus={(event) => event.preventDefault()}
                onEscapeKeydown={leavePicker}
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
