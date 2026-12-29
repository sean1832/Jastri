<script lang="ts">
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";

    interface Props {
        /** Name of the template. */
        name: string;
    }

    let { name }: Props = $props();
</script>

<span class="bg-link/15 text-link inline-flex h-5 max-w-50 min-w-0 items-center gap-1 rounded-full pr-2 pl-1.5 text-xs">
    <LayoutTemplateIcon class="size-3 shrink-0" />
    <span class="truncate">{name}</span>
</span>
