<script lang="ts">
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";

    interface Props {
        /** Name of the template. */
        name: string;
        onclick: () => void;
    }

    let { name, onclick }: Props = $props();
</script>

<!-- the row menu offers the same to the keyboard -->
<button
    type="button"
    class="bg-link/15 text-link hover:bg-link/30 pointer-events-auto inline-flex h-5 max-w-50 min-w-0 cursor-pointer items-center gap-1 rounded-full pr-2 pl-1.5 text-xs"
    data-tooltip={`Edit ${name}`}
    aria-label={`Edit ${name}`}
    tabindex={-1}
    {onclick}
>
    <LayoutTemplateIcon class="size-3 shrink-0" />
    <span class="truncate">{name}</span>
</button>
