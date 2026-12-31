<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import type { JsonValue } from "../document/value";

    interface Props {
        /** Root value of the rows. */
        root: JsonValue;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Whether it is a bar over the first rows, instead of a part of the header above them. */
        isOverRows?: boolean;
        /** Gives the label of a row on screen. Undefined for one that is gone. */
        findLabel: (containerId: number, valueId: number) => string | undefined;
    }

    /** An object or list whose heading is out of view, while its rows are not. */
    interface PathPart {
        readonly valueId: number;
        readonly label: string;
    }

    const HEADING_PIXELS = 36; // the bar over the rows is as high

    let { root, openIds, page, isOverRows = false, findLabel }: Props = $props();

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
        const form = page?.lastElementChild; // before it, the bar over the rows
        if (page == null || form == null) {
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
        if (page == null) {
            return []; // the JSON takes the place of the form, which leaves null behind
        }
        const top = page.getBoundingClientRect().top + (isOverRows ? HEADING_PIXELS : 0); // of the rows in view
        const ids: number[] = [];
        let rows = page.querySelector("[data-rows]");
        while (rows !== null) {
            // the first name appears once its heading is out of view. Inside it, a name joins once half of its heading is
            const edge = top - (ids.length === 0 ? HEADING_PIXELS : HEADING_PIXELS / 2);
            const section = [...rows.children].findLast((block) => {
                return block.localName === "section" && block.getBoundingClientRect().top < edge;
            });
            const heading = section?.firstElementChild;
            const innerRows = heading?.nextElementSibling; // none while it is closed
            if (section === undefined || heading == null || !(innerRows instanceof HTMLElement)) {
                break;
            }
            if (section.getBoundingClientRect().bottom <= top) {
                break;
            }
            ids.push(Number(heading.id.slice("row-".length)));
            rows = innerRows;
        }
        return ids;
    }

    function goTo(valueId: number): void {
        const row = document.getElementById(`row-${valueId}`);
        row?.scrollIntoView({ block: "start" }); // clear of the bar over the rows, by the scroll padding of the page
        row?.focus({ preventScroll: true });
    }

    async function collapse(valueId: number): Promise<void> {
        openIds.delete(valueId);
        await tick();
        goTo(valueId);
    }
</script>

<!-- the headings themselves stay in place, as dragging and linked scrolling measure them -->
{#if current !== undefined}
    <!-- the keyboard reaches the headings themselves -->
    <nav
        class={[
            "flex items-center gap-1 whitespace-nowrap",
            isOverRows ? "bg-background absolute inset-x-0 top-0 h-9 border-b px-6" : "-ml-2 min-w-0",
        ]}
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
{:else if !isOverRows}
    <h2 class="text-muted-foreground text-xs">Form</h2>
{/if}
