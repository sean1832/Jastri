<script lang="ts">
    import CircleQuestionMarkIcon from "@lucide/svelte/icons/circle-question-mark";
    import Tooltip from "../controls/Tooltip.svelte";

    interface Props {
        /** Label of the field, for screen readers. */
        label: string;
        /** Description of the field. */
        text: string;
    }

    let { label, text }: Props = $props();
</script>

<Tooltip {text} opensOnClick>
    {#snippet trigger(attributes)}
        <button
            {...attributes}
            type="button"
            class="text-muted-foreground hover:text-foreground pointer-events-auto flex size-5 shrink-0 items-center justify-center rounded-sm"
            aria-label={`Description of ${label}`}
        >
            <CircleQuestionMarkIcon class="size-3.5" />
        </button>
    {/snippet}
</Tooltip>
