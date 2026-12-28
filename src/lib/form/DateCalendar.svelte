<script lang="ts">
    import { parseDate } from "@internationalized/date";
    import type { DateValue } from "@internationalized/date";
    import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { Calendar, Popover } from "bits-ui";
    import Button from "../controls/Button.svelte";
    import Select from "../controls/Select.svelte";
    import type { SelectItem } from "../controls/Select.svelte";
    import { isDateText } from "./date-time-text";

    interface Props {
        id: string;
        /** Name of the calendar, for screen readers. */
        label: string;
        /** Text of the date box. The calendar follows it while it is a date. */
        text: string;
        /** Date box the calendar hangs from. A press on it leaves the calendar open. */
        anchor: HTMLElement;
        /** Whether the focus goes to a day on opening. It stays in the date box otherwise. */
        isDayFocused: boolean;
        onPick: (text: string) => void;
        onEscape: () => void;
        onClose: () => void;
    }

    // English names as in the rest of the app, first day of the week from the region of the user
    const LOCALE = `en-${new Intl.Locale(navigator.language).maximize().region ?? "US"}`;

    const MONTHS = Array.from({ length: 12 }, (_, index) => buildMonthItem(index + 1));
    const YEAR_REACH = 100; // years in the list before and after the shown one
    const YEAR_MIN = 1;
    const YEAR_MAX = 9999; // four digits in the file

    let { id, label, text, anchor, isDayFocused, onPick, onEscape, onClose }: Props = $props();

    let calendar = $state<HTMLElement | null>(null);
    let shownDay = $state.raw<DateValue>(); // its month is on screen

    const date = $derived(isDateText(text) ? parseDate(text) : undefined);

    function buildMonthItem(month: number): SelectItem {
        const firstDay = new Date(2000, month - 1, 1);
        return { value: String(month), label: firstDay.toLocaleDateString("en", { month: "long" }) };
    }

    function buildYearItems(shownYear: number): SelectItem[] {
        const first = Math.max(YEAR_MIN, shownYear - YEAR_REACH);
        const last = Math.min(YEAR_MAX, shownYear + YEAR_REACH);
        return Array.from({ length: last - first + 1 }, (_, index) => {
            const year = String(first + index);
            return { value: year, label: year };
        });
    }

    /** Move the focus to the picked day, or to today without one. */
    export function focusDay(): void {
        calendar?.querySelector<HTMLElement>("[data-bits-day][data-focused]")?.focus({ preventScroll: true });
    }

    function focusOnOpen(event: Event): void {
        event.preventDefault(); // would go to the first button
        if (isDayFocused) {
            focusDay();
        }
    }

    function closeOnFocusOutside(event: FocusEvent): void {
        if (event.target instanceof Node && !anchor.contains(event.target)) {
            onClose();
        }
    }

    function pick(day: DateValue | undefined): void {
        if (day !== undefined) {
            onPick(day.toString());
        }
    }
</script>

{#snippet monthAndYear(shown: DateValue)}
    <div class="text-accent-foreground flex font-semibold">
        <Select
            label="Month"
            text={MONTHS[shown.month - 1].label.slice(0, 3)}
            value={String(shown.month)}
            groups={[MONTHS]}
            onSelect={(month) => (shownDay = shown.set({ month: Number(month) }))}
        />
        <Select
            label="Year"
            text={String(shown.year)}
            value={String(shown.year)}
            groups={[buildYearItems(shown.year)]}
            onSelect={(year) => (shownDay = shown.set({ year: Number(year) }))}
        />
    </div>
{/snippet}

<Popover.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
    <Popover.Portal>
        <!-- no focus trap, so the date can be typed while the calendar is open -->
        <Popover.Content
            {id}
            customAnchor={anchor}
            align="end"
            sideOffset={4}
            collisionPadding={8}
            trapFocus={false}
            aria-label={label}
            onOpenAutoFocus={focusOnOpen}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeydown={onEscape}
            onFocusOutside={closeOnFocusOutside}
            class="bg-popover text-popover-foreground z-30 w-50 rounded-lg border p-1.5 shadow-lg outline-none"
        >
            <!-- six weeks in every month, so the arrows stay in place -->
            <Calendar.Root
                bind:ref={calendar}
                bind:placeholder={shownDay}
                type="single"
                value={date}
                onValueChange={pick}
                calendarLabel={label}
                locale={LOCALE}
                weekdayFormat="short"
                fixedWeeks
                preventDeselect
                disableDaysOutsideMonth={false}
            >
                {#snippet children({ months, weekdays })}
                    <Calendar.Header class="flex items-center justify-between">
                        <Calendar.PrevButton>
                            {#snippet child({ props })}
                                <Button
                                    {...props}
                                    variant="ghost"
                                    class="text-muted-foreground size-6.5 p-0"
                                    title="Previous month"
                                    aria-label="Previous month"
                                >
                                    <ChevronLeftIcon />
                                </Button>
                            {/snippet}
                        </Calendar.PrevButton>
                        {@render monthAndYear(months[0].value)}
                        <Calendar.NextButton>
                            {#snippet child({ props })}
                                <Button
                                    {...props}
                                    variant="ghost"
                                    class="text-muted-foreground size-6.5 p-0"
                                    title="Next month"
                                    aria-label="Next month"
                                >
                                    <ChevronRightIcon />
                                </Button>
                            {/snippet}
                        </Calendar.NextButton>
                    </Calendar.Header>
                    {#each months as month (month.value.toString())}
                        <Calendar.Grid class="w-full table-fixed border-collapse">
                            <Calendar.GridHead>
                                <Calendar.GridRow>
                                    {#each weekdays as weekday (weekday)}
                                        <Calendar.HeadCell class="text-muted-foreground h-6.5 text-xs font-normal">
                                            {weekday.slice(0, 2)}
                                        </Calendar.HeadCell>
                                    {/each}
                                </Calendar.GridRow>
                            </Calendar.GridHead>
                            <Calendar.GridBody>
                                {#each month.weeks as week (week[0].toString())}
                                    <Calendar.GridRow>
                                        {#each week as day (day.toString())}
                                            <Calendar.Cell date={day} month={month.value} class="p-0">
                                                <Calendar.Day
                                                    class={[
                                                        "flex h-6.5 cursor-pointer items-center justify-center rounded-sm",
                                                        "not-data-selected:hover:bg-accent",
                                                        "not-data-selected:data-outside-month:text-muted-foreground data-outside-month:opacity-60",
                                                        "not-data-selected:data-today:text-link data-today:font-semibold",
                                                        "data-selected:bg-primary data-selected:text-primary-foreground",
                                                        "data-selected:focus-visible:outline-offset-1", // seen beside the fill
                                                    ]}
                                                />
                                            </Calendar.Cell>
                                        {/each}
                                    </Calendar.GridRow>
                                {/each}
                            </Calendar.GridBody>
                        </Calendar.Grid>
                    {/each}
                {/snippet}
            </Calendar.Root>
        </Popover.Content>
    </Popover.Portal>
</Popover.Root>
