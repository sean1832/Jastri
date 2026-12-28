<script lang="ts">
    import CalendarIcon from "@lucide/svelte/icons/calendar";
    import Button from "../controls/Button.svelte";
    import { completeDate, isDateStart } from "./date-time-text";
    import DateCalendar from "./DateCalendar.svelte";
    import DateTimePartBox from "./DateTimePartBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Date as in the file. Empty without one. */
        text: string;
        /** Receives a date, or an empty text. */
        onInput: (text: string) => void;
        onRemove: () => void;
        /** Receives true when the focus comes into the box or its calendar, and false when it leaves both. */
        onUseChange: (isInUse: boolean) => void;
    }

    let { id, label, text, onInput, onRemove, onUseChange }: Props = $props();

    let box = $state<HTMLElement>();
    let calendar = $state<DateCalendar>();
    let isOpen = $state(false);
    let isDayFocused = $state(false);

    /** Put the cursor in the box and open the calendar below it. */
    export function open(): void {
        focusInput();
        isDayFocused = false;
        isOpen = true;
    }

    function focusInput(): void {
        document.getElementById(id)?.focus();
    }

    function toggleCalendar(): void {
        focusInput();
        isDayFocused = true;
        isOpen = !isOpen;
    }

    // Alt+Down, the usual shortcut, moves the row
    function runKey(event: KeyboardEvent): void {
        if (event.key === "Escape" && isOpen) {
            event.preventDefault();
            event.stopPropagation(); // the row would take the focus
            isOpen = false;
            return;
        }
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (event.key !== "ArrowDown" || !isPlain) {
            return;
        }
        event.preventDefault();
        if (isOpen) {
            calendar?.focusDay();
            return;
        }
        isDayFocused = true;
        isOpen = true;
    }

    function pickDate(date: string): void {
        focusInput(); // starts a visit, so the pick is its own undo step
        isOpen = false;
        if (date !== text) {
            onInput(date);
        }
    }

    function leaveCalendar(): void {
        focusInput();
        isOpen = false;
    }

    function closeCalendar(): void {
        isOpen = false;
        if (!box?.contains(document.activeElement)) {
            onUseChange(false);
        }
    }

    // the focus may be on its way into the calendar
    function changeUse(isInUse: boolean): void {
        if (isInUse || !isOpen) {
            onUseChange(isInUse);
        }
    }
</script>

{#snippet calendarButton()}
    <Button
        variant="ghost"
        class="text-muted-foreground size-6 p-0"
        title="Pick a date"
        aria-label={`Pick a date for ${label}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        tabindex={-1}
        onclick={toggleCalendar}
    >
        <CalendarIcon />
    </Button>
{/snippet}

<DateTimePartBox
    bind:box
    {id}
    label={`${label}, date`}
    class="w-50"
    {text}
    placeholder="YYYY-MM-DD"
    message="Date must be a day that exists, such as 2026-12-28."
    removeLabel="Remove the date"
    complete={completeDate}
    isStart={isDateStart}
    {onInput}
    {onRemove}
    onUseChange={changeUse}
    onKey={runKey}
    pickerButton={calendarButton}
/>
{#if isOpen && box}
    <DateCalendar
        bind:this={calendar}
        id={`${id}-calendar`}
        label={`Date for ${label}`}
        {text}
        anchor={box}
        {isDayFocused}
        onPick={pickDate}
        onEscape={leaveCalendar}
        onClose={closeCalendar}
    />
{/if}
