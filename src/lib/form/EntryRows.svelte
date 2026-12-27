<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import type { SvelteSet } from "svelte/reactivity";
    import type { Edit } from "../document/edits";
    import type { Entry, GroupValue, ListValue } from "../document/value";
    import { buildLabel, buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte"; // groups and lists nest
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

    let { container, openIds, onEdit }: Props = $props();

    let shownCount = $state(ROWS_STEP);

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
</script>

{#each shownEntries as entry, index (entry.value.id)}
    {#if entry.value.kind === "group" || entry.value.kind === "list"}
        <section>
            <button
                type="button"
                class="hover:bg-sidebar -mx-3.5 flex h-9 w-[calc(100%+28px)] cursor-pointer items-center gap-1.5 border-t px-1.5 text-left whitespace-nowrap"
                aria-expanded={openIds.has(entry.value.id)}
                onclick={() => toggle(entry.value.id)}
            >
                <ChevronRightIcon
                    class={["text-muted-foreground size-4 shrink-0", openIds.has(entry.value.id) && "rotate-90"]}
                />
                <span class="text-accent-foreground truncate font-semibold">{buildLabel(entry, index)}</span>
                <span class="text-muted-foreground ml-1 min-w-0 flex-1 truncate">
                    {buildSummary(entry.value, isList)}
                </span>
            </button>
            {#if openIds.has(entry.value.id)}
                <!-- guide line under the chevron, 17px per level -->
                <div class="mb-3 ml-0.5 border-l pl-3.5">
                    <EntryRows container={entry.value} {openIds} {onEdit} />
                </div>
            {/if}
        </section>
    {:else}
        <ValueRow label={buildLabel(entry, index)} isItem={isList} value={entry.value} {onEdit} />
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
