<script lang="ts">
    import type { ClassValue } from "svelte/elements";
    import Checkbox from "../controls/Checkbox.svelte";
    import { MIXED_TEXT } from "./shared-settings";

    interface Props {
        id: string;
        label: string;
        isChecked: boolean;
        /** Whether the selected rows differ in the setting. */
        isMixed: boolean;
        isDisabled?: boolean;
        class?: ClassValue;
        onChange: (isChecked: boolean) => void;
    }

    let { id, label, isChecked, isMixed, isDisabled = false, class: className, onChange }: Props = $props();
</script>

<!-- a mixed one is not checked, so a click ticks it -->
<label class={["flex items-center gap-2", isDisabled && "text-muted-foreground", className]}>
    <Checkbox
        {id}
        checked={isChecked && !isMixed}
        indeterminate={isMixed}
        disabled={isDisabled}
        onchange={(event) => onChange(event.currentTarget.checked)}
    />
    {label}
    {#if isMixed}
        <span class="text-muted-foreground text-xs">{MIXED_TEXT}</span>
    {/if}
</label>
