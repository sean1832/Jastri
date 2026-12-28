<script lang="ts">
    import CalendarIcon from "@lucide/svelte/icons/calendar";
    import Button from "../controls/Button.svelte";
    import { isDateStart, isDateText } from "./date-text";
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

    let picker: HTMLInputElement;
    let isTyping = $state(false);

    const isDate = $derived(isDateText(text));
    const isWrong = $derived(text !== "" && !isDate && !(isTyping && isDateStart(text)));

    function endTyping(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isTyping = false; // still active when only the window lost the focus
        }
    }
</script>

<div class={["relative", text.length <= SHORT_LENGTH_MAX && "max-w-50"]}>
    <!-- opens the calendar of the system, below the whole box and at the date in it -->
    <input
        bind:this={picker}
        type="date"
        class="pointer-events-none absolute inset-0 size-full opacity-0"
        tabindex={-1}
        aria-hidden="true"
        value={isDate ? text : ""}
        oninput={(event) => onInput(event.currentTarget.value)}
    />
    <div class="relative" onfocusin={() => (isTyping = true)} onfocusout={endTyping}>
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
        tabindex={-1}
        onclick={() => picker.showPicker()}
    >
        <CalendarIcon />
    </Button>
</div>
{#if isWrong}
    <p
        id={`${id}-message`}
        role="status"
        class="border-destructive bg-destructive/10 w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
    >
        Not a date. A date looks like 2026-12-28.
    </p>
{/if}
