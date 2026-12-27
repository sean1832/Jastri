<script lang="ts">
    import type { SvelteSet } from "svelte/reactivity";
    import type { JsonValue } from "../document/value";
    import EntryRows from "./EntryRows.svelte";
    import ValueRow from "./ValueRow.svelte";

    interface Props {
        /** Root value of the file. */
        root: JsonValue;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
    }

    let { root, openIds }: Props = $props();
</script>

<div class="mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]">
    {#if root.kind === "group" || root.kind === "list"}
        <!-- another root is another file, start at its first rows -->
        {#key root.id}
            <EntryRows container={root} {openIds} />
        {/key}
    {:else}
        <ValueRow label="Value" isItem={false} value={root} />
    {/if}
</div>
