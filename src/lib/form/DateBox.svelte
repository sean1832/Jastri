<script lang="ts">
    import CalendarIcon from "@lucide/svelte/icons/calendar";
    import Button from "../controls/Button.svelte";
    import { isDateStart, isDateText } from "./date-text";
    import DateCalendar from "./DateCalendar.svelte";
    import TextBox from "./TextBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than a date. */
        text: string;
        onInput: (text: string) => void;
    }

    const SHORT_LENGTH_MAX = 20; // a longer text needs the full width

    let { id, label, text, onInput }: Props = $props();

    let box = $state<HTMLElement>();
    let calendar = $state<DateCalendar>();
    let isTyping = $state(false);
    let isOpen = $state(false);

    const isDate = $derived(isDateText(text));
    const isWrong = $derived(text !== "" && !isDate && !(isTyping && isDateStart(text)));

    function endTyping(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isTyping = false; // still active when only the window lost the focus
        }
    }

    function focusInput(): void {
        document.getElementById(id)?.focus();
    }

    function toggleCalendar(): void {
        focusInput(); // starts a visit, so the pick is its own undo step
        isOpen = !isOpen;
    }

    // Alt+Down, the usual shortcut, moves the row
    function openFromKey(event: KeyboardEvent): void {
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (event.key !== "ArrowDown" || !isPlain || event.isComposing) {
            return;
        }
        event.preventDefault();
        if (isOpen) {
            calendar?.focusDay();
            return;
        }
        isOpen = true;
    }

    function pickDate(date: string): void {
        if (date !== text) {
            onInput(date);
        }
        leaveCalendar();
    }

    function leaveCalendar(): void {
        isOpen = false;
        focusInput();
    }
</script>

<div bind:this={box} class={["relative", text.length <= SHORT_LENGTH_MAX && "max-w-50"]}>
    <div role="presentation" onfocusin={() => (isTyping = true)} onfocusout={endTyping} onkeydown={openFromKey}>
        <TextBox
            {id}
            class="pr-8"
            {text}
            placeholder="YYYY-MM-DD"
            messageId={isWrong ? `${id}-message` : undefined}
            {onInput}
        />
    </div>
    <Button
        variant="ghost"
        class="text-muted-foreground absolute top-0.5 right-0.5 size-6 p-0"
        title="Pick a date"
        aria-label={`Pick a date for ${label}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        tabindex={-1}
        onclick={toggleCalendar}
    >
        <CalendarIcon />
    </Button>
</div>
{#if isOpen && box}
    <DateCalendar
        bind:this={calendar}
        id={`${id}-calendar`}
        label={`Date for ${label}`}
        {text}
        anchor={box}
        onPick={pickDate}
        onEscape={leaveCalendar}
        onClose={() => (isOpen = false)}
    />
{/if}
{#if isWrong}
    <p
        id={`${id}-message`}
        role="status"
        class="border-destructive bg-destructive/10 w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
    >
        Not a date. A date looks like 2026-12-28.
    </p>
{/if}
