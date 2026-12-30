<script lang="ts">
    import { splitKey } from "../document/search";
    import type { SearchQuery } from "../document/search";

    interface Props {
        /** Key to show. */
        text: string;
        /** Text to mark. Null marks nothing. */
        searchQuery: SearchQuery | null;
    }

    let { text, searchQuery }: Props = $props();
</script>

{#each splitKey(text, searchQuery) as part, index (index)}{#if part.isMarked}<mark
            class="bg-mark text-mark-foreground rounded-xs"
        >
            {part.text}
        </mark>{:else}{part.text}{/if}{/each}
