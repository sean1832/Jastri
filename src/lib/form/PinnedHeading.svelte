<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import type { JsonValue } from "../document/value";

    interface Props {
        /** Root value of the rows. The element after this component holds them. */
        root: JsonValue;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Whether the header of a template lies over the top of the page. */
        isBelowHeader: boolean;
        /** Gives the label of a row on screen. Undefined for one that is gone. */
        findLabel: (containerId: number, valueId: number) => string | undefined;
    }

    /** An object or list whose heading is out of view, while its rows are not. */
    interface PathPart {
        readonly valueId: number;
        readonly label: string;
    }

    const BAR_PIXELS = 36; // as high as a heading

    let { root, openIds, page, isBelowHeader, findLabel }: Props = $props();

    let place: HTMLElement;
    let pathIds = $state.raw<readonly number[]>([]); // from the outermost

    const path = $derived.by((): PathPart[] => {
        const parts: PathPart[] = [];
        let containerId = root.id;
        for (const valueId of pathIds) {
            const label = findLabel(containerId, valueId);
            if (label === undefined) {
                break; // removed or closed, the next look at the page drops it
            }
            parts.push({ valueId, label });
            containerId = valueId;
        }
        return parts;
    });
    const parents = $derived(path.slice(0, -1));
    const current = $derived(path.at(-1));

    // rows that open, close, or grow change the height of the form
    $effect(() => {
        const form = place.parentElement;
        if (page === undefined || form === null) {
            return;
        }
        const scroller = page;
        scroller.addEventListener("scroll", updatePath, { passive: true });
        const observer = new ResizeObserver(updatePath);
        observer.observe(form);
        return () => {
            scroller.removeEventListener("scroll", updatePath);
            observer.disconnect();
        };
    });

    // a moved row may leave the height as it was
    $effect(() => {
        void root;
        updatePath();
    });

    function updatePath(): void {
        const newIds = findPathIds();
        if (newIds.join() !== pathIds.join()) {
            pathIds = newIds;
        }
    }

    // from the root inwards, only into the object or list at the top of the page
    function findPathIds(): number[] {
        const barTop = place.getBoundingClientRect().top;
        const ids: number[] = [];
        let rows = place.nextElementSibling;
        while (rows !== null) {
            // the first bar appears exactly over the heading. Inside it, a name joins once the bar covers half of the heading
            const edge = ids.length === 0 ? barTop : barTop + BAR_PIXELS / 2;
            const section = [...rows.children].findLast((block) => {
                return block.localName === "section" && block.getBoundingClientRect().top < edge;
            });
            const heading = section?.firstElementChild;
            const innerRows = heading?.nextElementSibling; // none while it is closed
            if (section === undefined || heading == null || !(innerRows instanceof HTMLElement)) {
                break;
            }
            if (section.getBoundingClientRect().bottom <= barTop + BAR_PIXELS) {
                break;
            }
            ids.push(Number(heading.id.slice("row-".length)));
            rows = innerRows;
        }
        return ids;
    }

    function goTo(valueId: number): void {
        const row = document.getElementById(`row-${valueId}`);
        row?.scrollIntoView({ block: "start" }); // clear of the bar, by the scroll padding of the page
        row?.focus({ preventScroll: true });
    }

    async function collapse(valueId: number): Promise<void> {
        openIds.delete(valueId);
        await tick();
        goTo(valueId);
    }
</script>

<!-- takes no room, so the rows stay where they are. The rows are not pinned themselves, as dragging and linked scrolling measure them -->
<div bind:this={place} class={["sticky z-20 h-0", isBelowHeader ? "top-[45px]" : "top-0"]}>
    {#if current !== undefined}
        <!-- the keyboard reaches the headings themselves -->
        <nav
            class="bg-background absolute inset-x-[-38px] top-0 flex h-9 items-center gap-1 border-b px-6 whitespace-nowrap"
            aria-label="Place in the file"
        >
            <button
                type="button"
                class="text-muted-foreground hover:bg-accent grid size-7 shrink-0 cursor-pointer place-items-center rounded-sm"
                data-tooltip="Collapse"
                aria-label={`Collapse ${current.label}`}
                tabindex={-1}
                onclick={() => void collapse(current.valueId)}
            >
                <ChevronDownIcon class="size-4" />
            </button>
            {#each parents as { valueId, label } (valueId)}
                <button
                    type="button"
                    class="text-muted-foreground hover:text-accent-foreground min-w-0 shrink-1000 cursor-pointer truncate rounded-sm hover:underline"
                    tabindex={-1}
                    onclick={() => goTo(valueId)}
                >
                    {label}
                </button>
                <ChevronRightIcon class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
            {/each}
            <button
                type="button"
                class="text-accent-foreground min-w-0 cursor-pointer truncate rounded-sm font-semibold hover:underline"
                tabindex={-1}
                onclick={() => goTo(current.valueId)}
            >
                {current.label}
            </button>
        </nav>
    {/if}
</div>
