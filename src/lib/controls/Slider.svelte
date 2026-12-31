<script lang="ts">
    interface Props {
        id: string;
        /** Name for screen readers. */
        label: string;
        /** Smallest number, as text. */
        minimum: string;
        /** Largest number, as text. Above the smallest. */
        maximum: string;
        /** Distance between two places, as text. Above 0. */
        step: string;
        /** Number to show, at the closest place of the slider. */
        value: number;
        /** Runs when the pointer goes down, before the first change. */
        onDragStart: () => void;
        /** Receives a number in the range, as text. */
        onInput: (text: string) => void;
    }

    let { id, label, minimum, maximum, step, value, onDragStart, onInput }: Props = $props();

    // the browser moves the thumb to a place by itself, and the filled part has to end there too
    const shownValue = $derived.by((): number => {
        const start = Number(minimum);
        const lastPlace = Math.floor((Number(maximum) - start) / Number(step) + 1e-9); // 0.3 / 0.1 is just below 3
        const closestPlace = Math.round((value - start) / Number(step));
        const place = Math.min(lastPlace, Math.max(0, closestPlace));
        return Number((start + place * Number(step)).toPrecision(15)); // 0.3, not 0.30000000000000004
    });
    const filledFraction = $derived((shownValue - Number(minimum)) / (Number(maximum) - Number(minimum)));
</script>

<!-- the browser moves the value itself when a limit or the step changes, so that needs a new input -->
{#key `${minimum} ${maximum} ${step}`}
    <input
        type="range"
        {id}
        min={minimum}
        max={maximum}
        {step}
        value={shownValue}
        aria-label={label}
        style:--filled={`${filledFraction * 100}%`}
        class={[
            "h-7 w-full min-w-0 cursor-pointer appearance-none bg-transparent outline-none",
            "[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full",
            "[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--color-primary)_var(--filled),var(--color-input)_var(--filled))]",
            "[&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:-mt-1.25 [&::-webkit-slider-thumb]:size-3.5",
            "[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full",
            "focus-visible:[&::-webkit-slider-thumb]:outline-ring focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-offset-2",
        ]}
        onpointerdown={onDragStart}
        oninput={(event) => onInput(event.currentTarget.value)}
    />
{/key}
