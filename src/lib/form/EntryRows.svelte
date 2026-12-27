<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import type { Edit } from "../document/edits";
    import type { Entry, GroupValue, ListValue } from "../document/value";
    import { buildLabel, buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte"; // groups and lists nest
    import NameBox from "./NameBox.svelte";
    import ValueRow from "./ValueRow.svelte";

    interface Props {
        /** Group or list whose fields or items are shown. */
        container: GroupValue | ListValue;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    const ROWS_STEP = 200; // more at once makes the page slow
    const HEADING_CLASS = "-mx-3.5 flex h-9 w-[calc(100%+28px)] items-center gap-1.5 border-t px-1.5 whitespace-nowrap";

    let { container, openIds, onEdit }: Props = $props();

    let shownCount = $state(ROWS_STEP);
    let namingId = $state<number | null>(null); // group or list whose name is a box

    const isList = $derived(container.kind === "list");
    const entries: readonly Entry[] = $derived(container.kind === "group" ? container.fields : container.items);
    const shownEntries = $derived(entries.slice(0, shownCount));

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

    // on to the heading or the value
    async function leaveName(id: number): Promise<void> {
        namingId = null;
        await tick();
        const next = document.getElementById(`heading-${id}`) ?? document.getElementById(`value-${id}`);
        if (next === null) {
            document.getElementById(`name-${id}`)?.blur(); // a null has no box
            return;
        }
        next.focus();
    }
</script>

{#each shownEntries as entry, index (entry.value.id)}
    {#snippet nameBox()}
        {#if container.kind === "group" && "key" in entry}
            <NameBox
                field={entry}
                group={container}
                {onEdit}
                onDone={() => void leaveName(entry.value.id)}
                onLeave={() => (namingId = null)}
            />
        {/if}
    {/snippet}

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
                    <span class="text-accent-foreground truncate font-semibold">{buildLabel(entry, index)}</span>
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
                label={buildLabel(entry, index)}
                isItem={isList}
                value={entry.value}
                {onEdit}
                nameBox={isList ? undefined : nameBox}
            />
        </div>
    {/if}
{:else}
    <p class="text-muted-foreground py-1.5 text-xs">{isList ? "No items yet." : "No fields yet."}</p>
{/each}

{#if entries.length > shownCount}
    <button
        type="button"
        class="text-link hover:bg-accent -mx-3.5 h-8 cursor-pointer rounded-sm px-3.5"
        onclick={() => (shownCount += ROWS_STEP)}
    >
        Show more ({entries.length - shownCount} left)
    </button>
{/if}
