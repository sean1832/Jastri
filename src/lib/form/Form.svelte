<script lang="ts">
    import type { SvelteSet } from "svelte/reactivity";
    import { tick } from "svelte";
    import { replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { JsonValue } from "../document/value";
    import EntryRows from "./EntryRows.svelte";
    import { findRowCommand } from "./row-shortcuts";
    import ValueRow from "./ValueRow.svelte";

    interface Props {
        /** Root value of the file. */
        root: JsonValue;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        onSelect: (id: number) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    let { root, openIds, selectedId, onSelect, onEdit }: Props = $props();

    async function convertRoot(newValue: JsonValue): Promise<void> {
        const { id } = root;
        onEdit((oldRoot) => replaceValue(oldRoot, id, newValue));
        await tick();
        const next = document.getElementById(`value-${id}`) ?? document.getElementById(`add-${id}`);
        next?.focus();
    }

    // the selected row takes its shortcuts while the focus is elsewhere, such as on the Undo button
    function runSelectedRowKey(event: KeyboardEvent): void {
        const { target } = event;
        if (event.defaultPrevented || selectedId === null || findRowCommand(event) === null) {
            return;
        }
        const row = document.getElementById(`row-${selectedId}`);
        if (row === null || !(target instanceof Element) || row.contains(target)) {
            return;
        }
        if (target.closest("[role=menu], [role=dialog], [role=alertdialog]") !== null) {
            return;
        }
        event.preventDefault();
        row.focus();
        const { key, altKey, ctrlKey, metaKey } = event;
        row.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, ctrlKey, metaKey, bubbles: true }));
    }
</script>

<svelte:window onkeydown={runSelectedRowKey} />

<!-- a container at every level, so a long name can take the width of its row -->
<div class="@container mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]">
    {#if root.kind === "group" || root.kind === "list"}
        <!-- another root is another file, start at its first rows -->
        {#key root.id}
            <EntryRows container={root} {openIds} {selectedId} {onSelect} {onEdit} />
        {/key}
    {:else}
        <ValueRow
            label="Value"
            isItem={false}
            value={root}
            isSelected={false}
            {onEdit}
            onConvert={(newValue) => void convertRoot(newValue)}
        />
    {/if}
</div>
