<script lang="ts">
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";

    interface Props {
        /** Name of the template. */
        name: string;
        /** Show the template. Undefined where it cannot be opened. */
        onclick?: () => void;
    }

    const LOOK =
        "bg-link/15 text-link inline-flex h-5 max-w-50 min-w-0 items-center gap-1 rounded-full pr-2 pl-1.5 text-xs";

    let { name, onclick }: Props = $props();
</script>

{#snippet content()}
    <LayoutTemplateIcon class="size-3 shrink-0" />
    <span class="truncate">{name}</span>
{/snippet}

{#if onclick === undefined}
    <span class={LOOK}>{@render content()}</span>
{:else}
    <!-- the row menu offers the same to the keyboard -->
    <button
        type="button"
        class={[LOOK, "hover:bg-link/30 pointer-events-auto cursor-pointer"]}
        data-tooltip={`Edit ${name}`}
        aria-label={`Edit ${name}`}
        tabindex={-1}
        {onclick}
    >
        {@render content()}
    </button>
{/if}
