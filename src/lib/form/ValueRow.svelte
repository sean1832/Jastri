<script lang="ts">
    import type { BooleanValue, NullValue, NumberValue, TextValue } from "../document/value";

    interface Props {
        label: string;
        isItem: boolean;
        value: TextValue | NumberValue | BooleanValue | NullValue;
    }

    let { label, isItem, value }: Props = $props();
</script>

<!-- reaches past the text on both sides, so the hover color does not touch it -->
<div class="hover:bg-muted -mx-3.5 grid grid-cols-[170px_minmax(0,1fr)] gap-2.5 rounded-sm px-3.5 py-1">
    <span
        class={[
            "flex min-h-7 items-center wrap-anywhere",
            isItem ? "text-muted-foreground" : "text-accent-foreground font-semibold",
        ]}
    >
        {label}
    </span>
    <span class="flex min-h-7 items-center wrap-anywhere whitespace-pre-wrap">
        {#if value.kind === "null"}
            <span class="text-muted-foreground font-mono text-xs">null</span>
        {:else if value.kind === "boolean"}
            {value.isTrue}
        {:else}
            {value.text}
        {/if}
    </span>
</div>
