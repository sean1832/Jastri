<script lang="ts">
    import type { SvelteSet } from "svelte/reactivity";
    import { tick } from "svelte";
    import { replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { JsonValue } from "../document/value";
    import EntryRows from "./EntryRows.svelte";
    import ValueRow from "./ValueRow.svelte";

    interface Props {
        /** Root value of the file. */
        root: JsonValue;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    let { root, openIds, onEdit }: Props = $props();

    async function convertRoot(newValue: JsonValue): Promise<void> {
        const { id } = root;
        onEdit((oldRoot) => replaceValue(oldRoot, id, newValue));
        await tick();
        const next = document.getElementById(`value-${id}`) ?? document.getElementById(`add-${id}`);
        next?.focus();
    }
</script>

<!-- a container at every level, so a long name can take the width of its row -->
<div class="@container mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]">
    {#if root.kind === "group" || root.kind === "list"}
        <!-- another root is another file, start at its first rows -->
        {#key root.id}
            <EntryRows container={root} {openIds} {onEdit} />
        {/key}
    {:else}
        <ValueRow
            label="Value"
            isItem={false}
            value={root}
            {onEdit}
            onConvert={(newValue) => void convertRoot(newValue)}
        />
    {/if}
</div>
