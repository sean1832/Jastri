<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import { addField, addItem } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Entry, GroupValue, JsonValue, ListValue } from "../document/value";
    import AddButton from "./AddButton.svelte";
    import { buildLabel, buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte"; // groups and lists nest
    import { buildNewName } from "./field-name";
    import { buildFirstValue } from "./field-types";
    import type { FieldType } from "./field-types";
    import NameBox from "./NameBox.svelte";
    import ValueRow from "./ValueRow.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Group or list whose fields or items are shown. */
        container: GroupValue | ListValue;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    /** A field that was just added and has no name yet. */
    interface NewField {
        readonly id: number;
        readonly visit: number;
        readonly rootBefore: JsonValue;
    }

    const ROWS_STEP = 200; // more at once makes the page slow
    const HEADING_CLASS = "-mx-3.5 flex h-9 w-[calc(100%+28px)] items-center gap-1.5 border-t px-1.5 whitespace-nowrap";

    let { container, openIds, onEdit }: Props = $props();

    let shownCount = $state(ROWS_STEP);
    let addedCount = $state(0); // rows at the end that show even when rows before them do not
    let namingId = $state<number | null>(null); // group or list whose name is a box
    let newField = $state.raw<NewField | null>(null);

    const isList = $derived(container.kind === "list");
    const entries: readonly Entry[] = $derived(container.kind === "group" ? container.fields : container.items);
    const hiddenCount = $derived(Math.max(0, entries.length - shownCount - addedCount));
    const shownEntries = $derived(
        hiddenCount === 0 ? entries : [...entries.slice(0, shownCount), ...entries.slice(shownCount + hiddenCount)],
    );

    // place in the group or list, from the place on screen
    function toIndex(place: number): number {
        return place < shownCount ? place : place + hiddenCount;
    }

    function toggle(id: number): void {
        if (openIds.has(id)) {
            openIds.delete(id);
            return;
        }
        openIds.add(id);
    }

    // F2 renames, as in file lists and spreadsheets
    function startNaming(event: KeyboardEvent, id: number): void {
        if (event.key !== "F2" || isList) {
            return;
        }
        event.preventDefault();
        void openName(id);
    }

    async function openName(id: number): Promise<void> {
        if (isList) {
            return; // items have no name
        }
        namingId = id;
        await tick();
        const box = document.getElementById(`name-${id}`);
        if (box instanceof HTMLInputElement) {
            box.focus();
            box.select();
        }
    }

    // on to the value, or to the heading of a group or list
    async function leaveName(id: number): Promise<void> {
        const isNew = newField?.id === id;
        namingId = null;
        newField = null;
        if (isNew) {
            await focusNewValue(id);
            return;
        }
        await tick();
        const next = document.getElementById(`heading-${id}`) ?? document.getElementById(`value-${id}`);
        if (next === null) {
            document.getElementById(`name-${id}`)?.blur(); // a null has no box
            return;
        }
        next.focus();
    }

    function add(type: FieldType): void {
        const { id: containerId } = container;
        const value = buildFirstValue(type);
        const visit = buildVisit();
        addedCount += 1;
        if (value.kind === "group" || value.kind === "list") {
            openIds.add(value.id);
        }
        if (container.kind === "list") {
            const index = container.items.length;
            onEdit((root) => addItem(root, containerId, index, value), visit);
            void focusNewValue(value.id);
            return;
        }
        const index = container.fields.length;
        const name = buildNewName(container);
        onEdit((root) => {
            newField = { id: value.id, visit, rootBefore: root };
            return addField(root, containerId, index, name, value);
        }, visit);
        void openName(value.id);
    }

    // Escape on the first name takes the field back
    async function cancelNewField(): Promise<void> {
        if (newField === null) {
            return;
        }
        const { visit, rootBefore } = newField;
        const { id: containerId } = container;
        namingId = null;
        newField = null;
        onEdit(() => rootBefore, visit);
        await tick();
        document.getElementById(`add-${containerId}`)?.focus();
    }

    // the box of a single value, the Add button in a new group or list, else the one below a null
    async function focusNewValue(id: number): Promise<void> {
        await tick();
        const next =
            document.getElementById(`value-${id}`) ??
            document.getElementById(`add-${id}`) ??
            document.getElementById(`add-${container.id}`);
        next?.focus();
        if (next instanceof HTMLInputElement) {
            next.select(); // typing replaces the 0 of a new number
        }
    }

    function endNaming(): void {
        namingId = null;
        newField = null;
    }
</script>

{#snippet showMore()}
    <button
        type="button"
        class="text-link hover:bg-accent -mx-3.5 h-8 cursor-pointer rounded-sm px-3.5"
        onclick={() => (shownCount += ROWS_STEP)}
    >
        Show more ({hiddenCount} left)
    </button>
{/snippet}

{#each shownEntries as entry, place (entry.value.id)}
    {#snippet nameBox()}
        {#if container.kind === "group" && "key" in entry}
            <NameBox
                field={entry}
                group={container}
                {onEdit}
                addVisit={newField?.id === entry.value.id ? newField.visit : undefined}
                onDone={() => void leaveName(entry.value.id)}
                onCancel={newField?.id === entry.value.id ? () => void cancelNewField() : undefined}
                onLeave={endNaming}
            />
        {/if}
    {/snippet}

    {#if hiddenCount > 0 && place === shownCount}
        {@render showMore()}
    {/if}

    {#if entry.value.kind === "group" || entry.value.kind === "list"}
        <section>
            {#if namingId === entry.value.id}
                <div class={HEADING_CLASS}>
                    <ChevronRightIcon
                        class={["text-muted-foreground size-4 shrink-0", openIds.has(entry.value.id) && "rotate-90"]}
                    />
                    <div class="-ml-2 w-60">{@render nameBox()}</div>
                </div>
            {:else}
                <button
                    type="button"
                    id={`heading-${entry.value.id}`}
                    class={[HEADING_CLASS, "hover:bg-sidebar cursor-pointer text-left"]}
                    aria-expanded={openIds.has(entry.value.id)}
                    onclick={() => toggle(entry.value.id)}
                    ondblclick={() => void openName(entry.value.id)}
                    onkeydown={(event) => startNaming(event, entry.value.id)}
                >
                    <ChevronRightIcon
                        class={["text-muted-foreground size-4 shrink-0", openIds.has(entry.value.id) && "rotate-90"]}
                    />
                    <span class="text-accent-foreground truncate font-semibold">
                        {buildLabel(entry, toIndex(place))}
                    </span>
                    <span class="text-muted-foreground ml-1 min-w-0 flex-1 truncate">
                        {buildSummary(entry.value, isList)}
                    </span>
                </button>
            {/if}
            {#if openIds.has(entry.value.id)}
                <!-- guide line under the chevron, 17px per level -->
                <div class="mb-3 ml-0.5 border-l pl-3.5">
                    <EntryRows container={entry.value} {openIds} {onEdit} />
                </div>
            {/if}
        </section>
    {:else}
        <div role="presentation" onkeydown={(event) => startNaming(event, entry.value.id)}>
            <ValueRow
                label={buildLabel(entry, toIndex(place))}
                isItem={isList}
                value={entry.value}
                {onEdit}
                nameBox={isList ? undefined : nameBox}
            />
        </div>
    {/if}
{/each}

{#if hiddenCount > 0 && addedCount === 0}
    {@render showMore()}
{/if}

<AddButton {container} onAdd={add} />
