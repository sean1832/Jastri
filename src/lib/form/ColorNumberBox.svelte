<script lang="ts">
    import Input from "../controls/Input.svelte";

    interface Props {
        /** Name of the number, for screen readers. */
        label: string;
        /** Short name below the box. */
        mark: string;
        /** Whole number from 0 to `max`. */
        value: number;
        max: number;
        /** Receives a whole number from 0 to `max`. */
        onChange: (value: number) => void;
    }

    const KEY_STEP_WITH_SHIFT = 10;

    let { label, mark, value, max, onChange }: Props = $props();

    // typed digits, shown until the box is left. It may be empty or above the maximum
    let draft = $state.raw<{ typed: string; value: number } | null>(null);

    const shownText = $derived(draft?.value === value ? draft.typed : String(value));

    function update(input: HTMLInputElement): void {
        const typed = input.value.replace(/\D/g, "");
        input.value = typed; // the same text again would not redraw the box
        const newValue = typed === "" ? value : limit(Number(typed));
        draft = { typed, value: newValue };
        change(newValue);
    }

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
            return;
        }
        event.preventDefault();
        const step = event.shiftKey ? KEY_STEP_WITH_SHIFT : 1;
        draft = null;
        change(limit(value + (event.key === "ArrowUp" ? step : -step)));
    }

    function change(newValue: number): void {
        if (newValue !== value) {
            onChange(newValue);
        }
    }

    function limit(number: number): number {
        return Math.min(max, Math.max(0, number));
    }
</script>

<label class="text-muted-foreground grid min-w-0 flex-1 justify-items-center gap-0.5 text-xs">
    <Input
        class="text-foreground h-6.5 px-1 text-center"
        inputmode="numeric"
        autocomplete="off"
        aria-label={label}
        value={shownText}
        onfocus={(event) => event.currentTarget.select()}
        onblur={() => (draft = null)}
        oninput={(event) => update(event.currentTarget)}
        onkeydown={runKey}
    />
    <span aria-hidden="true">{mark}</span>
</label>
