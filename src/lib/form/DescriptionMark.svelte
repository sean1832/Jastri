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

    const textId = $props.id();

    let mark = $state.raw<HTMLButtonElement>();
    let isPinned = $state(false); // by a click
</script>

<button
    bind:this={mark}
    type="button"
    class="text-muted-foreground hover:text-foreground pointer-events-auto flex size-5 shrink-0 items-center justify-center rounded-sm"
    data-tooltip={isPinned ? undefined : text}
    aria-label={`Description of ${label}`}
    aria-describedby={textId}
    onclick={() => (isPinned = true)}
>
    <CircleQuestionMarkIcon class="size-3.5" />
</button>
<span id={textId} hidden>{text}</span>

{#if isPinned && mark}
    <Tooltip {text} anchor={mark} onDismiss={() => (isPinned = false)} />
{/if}
