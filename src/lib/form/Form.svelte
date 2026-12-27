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
        /** Receives null when the focus goes to an Add button, which is not a row. */
        onSelect: (id: number | null) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    const ROW_KEYS = ["Enter", " ", "ArrowLeft", "ArrowRight", "Delete"];

    let { root, openIds, selectedId, onSelect, onEdit }: Props = $props();

    let form: HTMLElement;

    async function convertRoot(newValue: JsonValue): Promise<void> {
        const { id } = root;
        onEdit((oldRoot) => replaceValue(oldRoot, id, newValue));
        await tick();
        const next = document.getElementById(`value-${id}`) ?? document.getElementById(`add-${id}`);
        next?.focus();
    }

    // a stop is what the arrow keys move between: a row, or a button at the end of rows
    function clearSelection(event: FocusEvent): void {
        const isRow = event.target instanceof Element && event.target.closest("[id^=row-]") !== null;
        if (!isRow) {
            onSelect(null);
        }
    }

    function runKey(event: KeyboardEvent): void {
        const { target } = event;
        if (event.defaultPrevented || event.isComposing || !(target instanceof Element)) {
            return;
        }
        if (target.closest("[role=menu], [role=dialog], [role=alertdialog]") !== null) {
            return;
        }
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (isPlain && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            runArrow(event, target);
            return;
        }
        runSelectedRowKey(event, target);
    }

    function runArrow(event: KeyboardEvent, target: Element): void {
        if (target.matches("input:not([type=checkbox]), textarea")) {
            return; // moves the caret
        }
        const stops = [...form.querySelectorAll<HTMLElement>("[data-stop]")];
        if (stops.length === 0) {
            return;
        }
        event.preventDefault(); // no scrolling
        const current = target.closest("[data-stop]") ?? document.getElementById(`row-${selectedId}`);
        const index = stops.findIndex((stop) => stop === current);
        const isDown = event.key === "ArrowDown";
        const next = index === -1 ? stops.at(isDown ? 0 : -1) : stops[index + (isDown ? 1 : -1)];
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: "nearest" });
    }

    // the selected row takes its keys while the focus is elsewhere, such as on the Undo button
    function runSelectedRowKey(event: KeyboardEvent, target: Element): void {
        const isRowKey = target === document.body && ROW_KEYS.includes(event.key);
        if (!isRowKey && findRowCommand(event) === null) {
            return;
        }
        const row = document.getElementById(`row-${selectedId}`);
        if (row === null || row.contains(target)) {
            return;
        }
        event.preventDefault();
        row.focus();
        const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
        row.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, ctrlKey, metaKey, shiftKey, bubbles: true }));
    }
</script>

<svelte:window onkeydown={runKey} />

<!-- a container at every level, so a long name can take the width of its row -->
<div
    bind:this={form}
    role="presentation"
    class="@container mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]"
    onfocusin={clearSelection}
>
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
