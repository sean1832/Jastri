<script lang="ts">
    import { twMerge } from "tailwind-merge";

    interface Props {
        /** Keys to press together, joined by a plus, such as "Ctrl+Shift+C". */
        keys: string;
        class?: string;
    }

    let { keys, class: className }: Props = $props();
</script>

<!-- the caps take the text color of the place, so they fit a light and a dark one -->
<kbd class={twMerge("inline-flex gap-0.5 font-sans text-xs", className)}>
    {#each keys.split("+") as key (key)}
        <kbd class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-sm bg-current/12 px-1 font-sans">
            {key}
        </kbd>
    {/each}
</kbd>
