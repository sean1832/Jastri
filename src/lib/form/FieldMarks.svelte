<script lang="ts">
    import EqualNotIcon from "@lucide/svelte/icons/equal-not";
    import type { FieldSettings } from "../document/shape";
    import DescriptionMark from "./DescriptionMark.svelte";

    interface Props {
        /** Label of the field, for screen readers. */
        label: string;
        /** Settings to show. */
        field: FieldSettings;
    }

    let { label, field }: Props = $props();
</script>

{#if field.isUnique}
    <span
        role="img"
        class="text-muted-foreground grid size-5 shrink-0 place-items-center"
        data-tooltip="Unique: no two items may have the same value"
        aria-label="Unique"
    >
        <EqualNotIcon class="size-3.5" />
    </span>
{/if}
{#if field.description !== undefined}
    <DescriptionMark {label} text={field.description} />
{/if}
