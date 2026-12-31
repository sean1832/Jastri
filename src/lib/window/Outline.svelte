<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick, untrack } from "svelte";
    import { SvelteMap, SvelteSet } from "svelte/reactivity";
    import { buildTemplatePage } from "../document/template-page";
    import type { ValuePlace } from "../document/value-range";
    import { buildCount } from "../form/entry-labels";
    import EntryCount from "../form/EntryCount.svelte";
    import type { OpenFile } from "./open-file.svelte";
    import { LINES_STEP, buildOutline, findPathIds } from "./outline";
    import type { MoreLine, OutlineLine } from "./outline";

    interface Props {
        /** File on screen. */
        file: OpenFile;
        /** Whether it is on screen. A closed one keeps its opened lines. */
        isShown: boolean;
        /** Receives the object or list to show in the form. */
        onGoTo: (place: ValuePlace) => void;
    }

    const INDENTATION_PIXELS = 12; // per level

    let { file, isShown, onGoTo }: Props = $props();

    const openIds = new SvelteSet<number>(); // not those of the form, so a look around changes nothing there
    const lineCounts = new SvelteMap<number, number>();
    let focusedId = $state<number | null>(null); // line that had the focus last

    const content = $derived.by(() => {
        const { document, templateKey } = file;
        const template = document.schema.templates.find(({ key }) => key === templateKey);
        return template === undefined ? document : buildTemplatePage(document, template);
    });
    const lines = $derived(buildOutline(content, { openIds, lineCounts }));
    const valueLines = $derived(lines.filter((line) => line.kind === "value"));
    // the innermost line around the selected row, as the line of the row itself may be closed away
    const currentId = $derived.by(() => {
        if (file.selectedId === null) {
            return null;
        }
        const pathIds = new Set(findPathIds(content.root, file.selectedId));
        return valueLines.findLast(({ place }) => pathIds.has(place.valueId))?.place.valueId ?? null;
    });
    // the one line that Tab reaches
    const tabId = $derived.by(() => {
        const isShown = valueLines.some(({ place }) => place.valueId === focusedId);
        return isShown ? focusedId : (currentId ?? valueLines.at(0)?.place.valueId ?? null);
    });

    // a closed outline has no height, so the line waits at its top for the next opening
    $effect(() => {
        const block = untrack(() => isShown) ? "nearest" : "start";
        document.getElementById(`outline-${currentId}`)?.scrollIntoView({ block });
    });

    function toggle(id: number): void {
        if (openIds.has(id)) {
            openIds.delete(id);
            return;
        }
        openIds.add(id);
    }

    // the first new line takes the focus, as the button may be gone
    async function showMore(line: MoreLine): Promise<void> {
        const index = lines.indexOf(line);
        const count = lineCounts.get(line.containerId) ?? LINES_STEP;
        lineCounts.set(line.containerId, count + LINES_STEP);
        await tick();
        const firstLine = lines.at(index);
        if (firstLine?.kind === "value") {
            focusLine(firstLine.place.valueId);
        }
    }

    // as in the file tree of VS Code
    function runKey(event: KeyboardEvent, line: OutlineLine): void {
        const { valueId, containerIds } = line.place;
        const index = valueLines.indexOf(line);
        switch (event.key) {
            case "ArrowDown":
                focusLine(valueLines.at(index + 1)?.place.valueId);
                break;
            case "ArrowUp":
                focusLine(valueLines[index - 1]?.place.valueId);
                break;
            case "ArrowRight":
                if (line.isOpen === false) {
                    openIds.add(valueId);
                } else if (line.isOpen === true) {
                    focusLine(valueLines.at(index + 1)?.place.valueId);
                }
                break;
            case "ArrowLeft":
                if (line.isOpen === true) {
                    openIds.delete(valueId);
                } else {
                    focusLine(containerIds.at(-1));
                }
                break;
            default:
                return;
        }
        event.preventDefault(); // the arrows would scroll the outline too
    }

    function focusLine(id: number | undefined): void {
        document.getElementById(`outline-${id}`)?.focus();
    }
</script>

{#if lines.length === 0}
    <p class="text-muted-foreground px-4 py-1">No objects or lists</p>
{/if}
<div role="tree" aria-label="Outline">
    {#each lines as line (line.kind === "value" ? line.place.valueId : `more-${line.containerId}`)}
        {#if line.kind === "value"}
            <div
                class={[
                    "hover:bg-accent relative flex h-7 items-center",
                    line.place.valueId === currentId && "bg-accent",
                ]}
                style:padding-left={`${8 + line.depth * INDENTATION_PIXELS}px`}
            >
                <!-- covers the line, the chevron lies on top -->
                <button
                    type="button"
                    id={`outline-${line.place.valueId}`}
                    role="treeitem"
                    class="focus:bg-muted absolute inset-0 cursor-pointer"
                    aria-label={`${line.label}, ${buildCount(line.value)}`}
                    aria-level={line.depth + 1}
                    aria-expanded={line.isOpen}
                    aria-selected={line.place.valueId === currentId}
                    tabindex={line.place.valueId === tabId ? 0 : -1}
                    onfocus={() => (focusedId = line.place.valueId)}
                    onclick={() => onGoTo(line.place)}
                    onkeydown={(event) => runKey(event, line)}
                ></button>
                {#if line.isOpen === undefined}
                    <span class="w-5 shrink-0"></span>
                {:else}
                    <button
                        type="button"
                        class="text-muted-foreground hover:text-foreground relative grid h-7 w-5 shrink-0 cursor-pointer place-items-center"
                        aria-label={line.isOpen ? `Collapse ${line.label}` : `Expand ${line.label}`}
                        tabindex={-1}
                        onclick={() => toggle(line.place.valueId)}
                    >
                        <ChevronRightIcon class="size-4 data-[open=true]:rotate-90" data-open={line.isOpen} />
                    </button>
                {/if}
                <span
                    class={[
                        "pointer-events-none relative min-w-0 truncate",
                        line.place.valueId === currentId && "text-accent-foreground",
                    ]}
                >
                    {line.label}
                </span>
                <span class="pointer-events-none relative ml-auto shrink-0 pr-4 pl-2 text-xs">
                    <EntryCount value={line.value} />
                </span>
            </div>
        {:else}
            <button
                type="button"
                class="text-link hover:bg-accent focus:bg-muted h-7 w-full cursor-pointer truncate text-left"
                style:padding-left={`${28 + line.depth * INDENTATION_PIXELS}px`}
                onclick={() => void showMore(line)}
            >
                Show more ({line.hiddenCount} left)
            </button>
        {/if}
    {/each}
</div>
