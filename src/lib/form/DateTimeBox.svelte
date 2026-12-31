<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import { tick } from "svelte";
    import Button from "../controls/Button.svelte";
    import Select from "../controls/Select.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { changeParts, completeDate, completeTime, joinDateTime, splitDateTime } from "../document/date-time-text";
    import { isDateStart, isTimeStart } from "../document/date-time-text";
    import DateCalendar from "./DateCalendar.svelte";
    import DateTimePartBox from "./DateTimePartBox.svelte";
    import { buildOffsetItems, fromOffsetValue, toOffsetValue } from "./offset-items";
    import TextBox from "./TextBox.svelte";
    import TimePicker from "./TimePicker.svelte";

    interface Props {
        /** Id of the first box, or of the first button without a box. */
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than a date and time. */
        text: string;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        onInput: (text: string) => void;
    }

    let { id, label, text, problem, onInput }: Props = $props();

    let dateBox = $state<DateTimePartBox>();
    let timeBox = $state<DateTimePartBox>();
    let calendar = $state<DateCalendar>();
    let timePicker = $state<TimePicker>();
    // a box in use stays while it is empty
    let isDateInUse = $state(false);
    let isTimeInUse = $state(false);
    let isTextInUse = $state(false); // or the box would split while a date is typed
    let lastOffset: string | null = null; // for a time that is cleared and typed again

    const parts = $derived(splitDateTime(text));
    const hasDateBox = $derived(isDateInUse || (parts !== null && parts.date !== ""));
    const hasTimeBox = $derived(isTimeInUse || (parts !== null && parts.time !== ""));
    // a box in use has a message of its own
    const buttonProblem = $derived(hasDateBox || hasTimeBox ? null : problem);
    const isTimeFirst = $derived(hasTimeBox && !hasDateBox);
    const dateId = $derived(isTimeFirst ? `${id}-date` : id);
    const timeId = $derived(isTimeFirst ? id : `${id}-time`);

    // fits the text, the offset, and the buttons, with some room for a wider system font
    const timeWidth = $derived.by((): string => {
        const hasFraction = parts !== null && parts.time.length > "14:30:00".length;
        if (parts === null || parts.offset === null) {
            return hasFraction ? "w-42" : "w-34";
        }
        return hasFraction ? "w-60" : "w-52";
    });

    const blankMessageId = $derived(buttonProblem === null ? undefined : `${id}-blank-message`);
    const buttonLook = $derived(
        ["h-7 max-w-full overflow-clip", buttonProblem !== null && "border-destructive"].filter(Boolean).join(" "),
    );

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

    function pickDate(date: string, leaveCalendar: () => void): void {
        leaveCalendar(); // starts a visit, so the pick is its own undo step
        change({ date });
    }

    // the clock keeps its time, so the text then means another moment
    async function changeOffset(offset: string): Promise<void> {
        if (parts === null || offset === parts.offset) {
            return;
        }
        lastOffset = offset;
        onInput(joinDateTime({ ...parts, offset }));
        await tick();
        if (parts.offset === null) {
            document.getElementById(timeId)?.focus(); // a time alone without an offset has no list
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
        timeBox?.open();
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

    function buildOffsetText(offset: string): string {
        if (offset === "") {
            return "No offset";
        }
        return offset === "Z" ? "UTC" : offset;
    }

    function leaveText(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isTextInUse = false; // still active when only the window lost the focus
        }
    }
</script>

{#snippet offsetList()}
    {#if parts !== null && parts.offset !== null}
        <Select
            label="UTC offset"
            text={buildOffsetText(parts.offset)}
            value={toOffsetValue(parts.offset)}
            groups={buildOffsetItems(parts)}
            class="text-muted-foreground h-6 shrink-0 whitespace-nowrap"
            onSelect={(value) => changeOffset(fromOffsetValue(value))}
        />
    {/if}
{/snippet}

{#if parts === null || isTextInUse}
    <ValidationMessage id={`${id}-message`} text={problem}>
        <div role="presentation" onfocusin={() => (isTextInUse = true)} onfocusout={leaveText}>
            <TextBox {id} {text} messageId={problem === null ? undefined : `${id}-message`} {onInput} />
        </div>
    </ValidationMessage>
{:else}
    <ValidationMessage id={`${id}-blank-message`} text={buttonProblem}>
        <div role="group" aria-label={label} class="flex min-w-0 flex-wrap items-start gap-1.5">
            {#if hasDateBox}
                <DateTimePartBox
                    bind:this={dateBox}
                    id={dateId}
                    {label}
                    part="date"
                    class="w-39"
                    text={parts.date}
                    placeholder="YYYY-MM-DD"
                    message="Date must be a day that exists, such as 2026-12-28."
                    complete={completeDate}
                    isStart={isDateStart}
                    onInput={(date) => change({ date })}
                    onRemove={removeDate}
                    onUseChange={(isInUse) => (isDateInUse = isInUse)}
                    pickerClass="w-50"
                    onPickerFocus={() => calendar?.focusDay()}
                >
                    {#snippet picker(leave)}
                        <DateCalendar
                            bind:this={calendar}
                            label={`Date for ${label}`}
                            text={parts.date}
                            onPick={(date) => pickDate(date, leave)}
                        />
                    {/snippet}
                </DateTimePartBox>
            {:else}
                <Button
                    id={dateId}
                    class={buttonLook}
                    aria-label={`Add a date to ${label}`}
                    aria-describedby={blankMessageId}
                    onclick={addDate}
                >
                    <PlusIcon />
                    Date
                </Button>
            {/if}
            {#if hasTimeBox}
                <DateTimePartBox
                    bind:this={timeBox}
                    id={timeId}
                    {label}
                    part="time"
                    class={timeWidth}
                    text={parts.time}
                    placeholder="hh:mm:ss"
                    message="Time must be from 00:00 to 23:59, such as 14:30."
                    complete={completeTime}
                    isStart={isTimeStart}
                    onInput={(time) => change({ time })}
                    onRemove={removeTime}
                    onUseChange={(isInUse) => (isTimeInUse = isInUse)}
                    controls={offsetList}
                    pickerClass="w-36"
                    onPickerFocus={() => timePicker?.focusHour()}
                >
                    {#snippet picker(leave)}
                        <!-- stays open, since a time takes more than one pick -->
                        <TimePicker
                            bind:this={timePicker}
                            text={parts.time}
                            onPick={(time) => change({ time })}
                            onDone={leave}
                        />
                    {/snippet}
                </DateTimePartBox>
            {:else}
                <Button
                    id={timeId}
                    class={buttonLook}
                    aria-label={`Add a time to ${label}`}
                    aria-describedby={blankMessageId}
                    onclick={addTime}
                >
                    <PlusIcon />
                    Time
                </Button>
            {/if}
        </div>
    </ValidationMessage>
{/if}
