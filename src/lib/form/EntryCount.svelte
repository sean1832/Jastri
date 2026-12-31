<script lang="ts">
    import type { ListValue, ObjectValue } from "../document/value";

    interface Props {
        /** Object or list to count. */
        value: ObjectValue | ListValue;
    }

    let { value }: Props = $props();
</script>

<!-- brackets as in JSON, so the type is clear without the color too -->
{#if value.kind === "object"}
    <span class="text-object shrink-0 font-mono">{`{${value.fields.length}}`}</span>
{:else}
    <span class="text-list shrink-0 font-mono">{`[${value.items.length}]`}</span>
{/if}
