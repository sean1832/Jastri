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
        /** Number to show. One outside the range shows at the closest end. */
        value: number;
        /** Runs when the pointer goes down, before the first change. */
        onDragStart: () => void;
        /** Receives a number in the range, as text. */
        onInput: (text: string) => void;
    }

    let { id, label, minimum, maximum, step, value, onDragStart, onInput }: Props = $props();

    const limitedValue = $derived(Math.min(Number(maximum), Math.max(Number(minimum), value)));
    const filledFraction = $derived((limitedValue - Number(minimum)) / (Number(maximum) - Number(minimum)));
</script>

<!-- the browser moves the value itself when a limit or the step changes, so that needs a new input -->
{#key `${minimum} ${maximum} ${step}`}
    <input
        type="range"
        {id}
        min={minimum}
        max={maximum}
        {step}
        value={limitedValue}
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
