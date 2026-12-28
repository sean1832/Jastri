<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import { tick } from "svelte";
    import Button from "../controls/Button.svelte";
    import { changeParts, completeTime, isTimeStart, joinDateTime, splitDateTime } from "./date-time-text";
    import DateBox from "./DateBox.svelte";
    import DateTimePartBox from "./DateTimePartBox.svelte";
    import TextBox from "./TextBox.svelte";

    interface Props {
        /** Id of the first box, or of the first button without a box. */
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than a date and time. */
        text: string;
        onInput: (text: string) => void;
    }

    let { id, label, text, onInput }: Props = $props();

    let dateBox = $state<DateBox>();
    // a box in use stays while it is empty
    let isDateInUse = $state(false);
    let isTimeInUse = $state(false);
    let isTextInUse = $state(false); // or the box would split while a date is typed
    let lastOffset: string | null = null; // for a time that is cleared and typed again

    const parts = $derived(splitDateTime(text));
    const hasDateBox = $derived(isDateInUse || (parts !== null && parts.date !== ""));
    const hasTimeBox = $derived(isTimeInUse || (parts !== null && parts.time !== ""));
    const isTimeFirst = $derived(hasTimeBox && !hasDateBox);
    const dateId = $derived(isTimeFirst ? `${id}-date` : id);
    const timeId = $derived(isTimeFirst ? id : `${id}-time`);

    function change(newParts: { date?: string; time?: string }): void {
        if (parts === null) {
            return;
        }
        const offset = parts.offset ?? lastOffset;
        const changed = changeParts({ ...parts, offset }, newParts);
        lastOffset = changed.offset;
        const newText = joinDateTime(changed);
        if (newText !== text) {
            onInput(newText);
        }
    }

    async function addDate(): Promise<void> {
        isDateInUse = true;
        await tick();
        dateBox?.open();
    }

    async function addTime(): Promise<void> {
        isTimeInUse = true;
        await tick();
        document.getElementById(timeId)?.focus();
    }

    async function removeDate(): Promise<void> {
        document.getElementById(dateId)?.focus(); // starts a visit, so this is its own undo step
        change({ date: "" });
        isDateInUse = false;
        await tick();
        document.getElementById(dateId)?.focus(); // now the button
    }

    async function removeTime(): Promise<void> {
        document.getElementById(timeId)?.focus();
        change({ time: "" });
        isTimeInUse = false;
        await tick();
        document.getElementById(timeId)?.focus();
    }

    function leaveText(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isTextInUse = false; // still active when only the window lost the focus
        }
    }
</script>

{#if parts === null || isTextInUse}
    <div role="presentation" onfocusin={() => (isTextInUse = true)} onfocusout={leaveText}>
        <TextBox {id} {text} messageId={parts === null ? `${id}-message` : undefined} {onInput} />
    </div>
    {#if parts === null}
        <p
            id={`${id}-message`}
            role="status"
            class="border-destructive bg-destructive/10 w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
        >
            Not a date or time. A date looks like 2026-12-28, a time like 14:30:00.
        </p>
    {/if}
{:else}
    <div role="group" aria-label={label} class="flex flex-wrap items-start gap-1.5">
        {#if hasDateBox}
            <DateBox
                bind:this={dateBox}
                id={dateId}
                {label}
                text={parts.date}
                onInput={(date) => change({ date })}
                onRemove={removeDate}
                onUseChange={(isInUse) => (isDateInUse = isInUse)}
            />
        {:else}
            <Button id={dateId} class="h-7" aria-label={`Add a date to ${label}`} onclick={addDate}>
                <PlusIcon />
                Date
            </Button>
        {/if}
        {#if hasTimeBox}
            <DateTimePartBox
                id={timeId}
                label={`${label}, time`}
                class="w-36"
                text={parts.time}
                placeholder="hh:mm:ss"
                message="Time must be from 00:00 to 23:59, such as 14:30."
                removeLabel="Remove the time"
                complete={completeTime}
                isStart={isTimeStart}
                onInput={(time) => change({ time })}
                onRemove={removeTime}
                onUseChange={(isInUse) => (isTimeInUse = isInUse)}
            />
        {:else}
            <Button id={timeId} class="h-7" aria-label={`Add a time to ${label}`} onclick={addTime}>
                <PlusIcon />
                Time
            </Button>
        {/if}
        {#if parts.offset}
            <span class="text-muted-foreground flex min-h-7 items-center" title="Hours from UTC, saved with the time">
                {parts.offset === "Z" ? "UTC" : parts.offset}
            </span>
        {/if}
    </div>
{/if}
