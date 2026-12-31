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

<!-- each mark keeps its place in every row, so the marks line up and the boxes are equally wide -->
<div class="flex shrink-0 items-center">
    <div class="grid size-5 place-items-center">
        {#if field.isUnique}
            <span
                role="img"
                class="text-muted-foreground"
                data-tooltip="Unique: no two items may have the same value"
                aria-label="Unique"
            >
                <EqualNotIcon class="size-3.5" />
            </span>
        {/if}
    </div>
    <div class="size-5">
        {#if field.description !== undefined}
            <DescriptionMark {label} text={field.description} />
        {/if}
    </div>
</div>
