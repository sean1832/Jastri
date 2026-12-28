<script lang="ts">
    interface Props {
        /** Time as in the file, such as `14:30:00`. Empty without one. */
        text: string;
        /** Receives a whole time on every pick. */
        onPick: (text: string) => void;
        /** Runs after Enter in the last list. */
        onDone: () => void;
    }

    const HOURS = buildNumbers(24);
    const SIXTIETHS = buildNumbers(60);
    const CURRENT_HOUR = HOURS[new Date().getHours()];

    let { text, onPick, onDone }: Props = $props();

    let lists = $state<HTMLElement[]>([]);
    let isCentered = false;

    const picked = $derived(splitTime(text));
    // the entry each list opens at and Tab goes to
    const starts = $derived(text === "" ? [CURRENT_HOUR, "00", "00"] : picked);

    // only a typed time can be out of view here. A list never moves under the mouse
    $effect(() => {
        starts.forEach((start, index) => scrollTo(lists[index], start));
        isCentered = true;
    });

    /** Move the focus to the picked hour, or to the current hour without one. */
    export function focusHour(): void {
        focusList(0);
    }

    function buildNumbers(count: number): string[] {
        return Array.from({ length: count }, (_, index) => String(index).padStart(2, "0"));
    }

    // the seconds without their fraction, and 00 for a time without seconds
    function splitTime(time: string): string[] {
        if (time === "") {
            return ["", "", ""];
        }
        const [hour, minute, second = "00"] = time.split(":");
        return [hour, minute, second.slice(0, 2)];
    }

    function findOption(list: HTMLElement | undefined, number: string): HTMLElement | null {
        return list?.querySelector<HTMLElement>(`[data-number="${number}"]`) ?? null;
    }

    // scrollIntoView could move the page too
    function scrollTo(list: HTMLElement | undefined, number: string): void {
        const option = findOption(list, number);
        if (list === undefined || option === null) {
            return;
        }
        const top = option.offsetTop;
        const isInView = top >= list.scrollTop && top + option.offsetHeight <= list.scrollTop + list.clientHeight;
        if (isInView && isCentered) {
            return;
        }
        list.scrollTop = top - (list.clientHeight - option.offsetHeight) / 2;
    }

    function focusList(index: number): void {
        findOption(lists[index], starts[index])?.focus();
    }

    function pick(index: number, number: string): void {
        if (number === picked[index]) {
            return; // keeps a fraction of a second
        }
        const [hour, minute, second = "00"] = (text || "00:00").split(":");
        const numbers = [hour, minute, second];
        numbers[index] = number;
        onPick(numbers.join(":"));
    }

    function runKey(event: KeyboardEvent, index: number): void {
        const { key, target: option } = event;
        if (!(option instanceof HTMLElement)) {
            return;
        }
        switch (key) {
            case "ArrowUp":
                focusSibling(option.previousElementSibling);
                break;
            case "ArrowDown":
                focusSibling(option.nextElementSibling);
                break;
            case "ArrowLeft":
                focusList(index - 1);
                break;
            case "ArrowRight":
                focusList(index + 1);
                break;
            case "Enter":
                pickAndGoOn(option, index, event.repeat);
                break;
            default:
                return;
        }
        event.preventDefault();
    }

    function focusSibling(option: Element | null): void {
        if (option instanceof HTMLElement) {
            option.focus();
        }
    }

    // to the next list, so Enter three times sets the whole time
    function pickAndGoOn(option: HTMLElement, index: number, isHeld: boolean): void {
        if (isHeld) {
            return;
        }
        pick(index, option.dataset.number ?? "");
        if (index === lists.length - 1) {
            onDone();
            return;
        }
        focusList(index + 1);
    }
</script>

{#snippet list(index: number, name: string, hint: string, numbers: readonly string[])}
    <div class="grid flex-1 gap-0.5">
        <span class="text-muted-foreground flex h-6.5 items-center justify-center text-xs" aria-hidden="true">
            {hint}
        </span>
        <!-- eight entries high, so half an entry shows at both ends around a centered one -->
        <div
            bind:this={lists[index]}
            role="listbox"
            aria-label={name}
            tabindex="-1"
            class="relative h-52 [scrollbar-width:none] overflow-y-auto overscroll-contain outline-none"
            onkeydown={(event) => runKey(event, index)}
        >
            {#each numbers as number (number)}
                <button
                    type="button"
                    role="option"
                    aria-selected={number === picked[index]}
                    data-number={number}
                    tabindex={number === starts[index] ? 0 : -1}
                    class={[
                        "flex h-6.5 w-full cursor-pointer items-center justify-center rounded-sm",
                        "not-aria-selected:hover:bg-accent aria-selected:bg-primary aria-selected:text-primary-foreground",
                    ]}
                    onclick={() => pick(index, number)}
                >
                    {number}
                </button>
            {/each}
        </div>
    </div>
{/snippet}

<div class="flex gap-1">
    {@render list(0, "Hours", "hh", HOURS)}
    {@render list(1, "Minutes", "mm", SIXTIETHS)}
    {@render list(2, "Seconds", "ss", SIXTIETHS)}
</div>
