<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import { tick } from "svelte";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";
    import type { JsonValue } from "../document/value";
    import type { InsertPlace } from "./insert-place";
    import type { OpenRows } from "./row-clipboard";

    interface Props {
        /** Root value of the rows. The element around this component holds them. */
        root: JsonValue;
        /** Rows on screen, by the id of their object or list. */
        openRows: ReadonlyMap<number, OpenRows>;
    }

    /** Line between two rows, in pixels from the upper left corner of the form. */
    interface Line {
        readonly top: number;
        readonly left: number;
        readonly width: number;
    }

    let { root, openRows }: Props = $props();

    let area: HTMLElement;
    let mark = $state.raw<HTMLElement>();
    let place = $state.raw<InsertPlace | null>(null); // null while nothing is inserted
    let line = $state.raw<Line | null>(null);
    let isAsking = $state(false);
    let groups = $state.raw<MenuGroups>([]); // stays, as a closing menu still shows

    // the rows may have moved
    $effect(() => {
        void root;
        line = place && measure(place);
    });

    /**
     * Show a place, and ask for the type of a new value there.
     *
     * @param newPlace - Place in an object or list that takes new values.
     */
    export async function ask(newPlace: InsertPlace): Promise<void> {
        place = newPlace;
        line = measure(newPlace);
        groups = openRows.get(newPlace.containerId)?.buildNewItems(newPlace.index) ?? [];
        await tick();
        mark?.scrollIntoView({ block: "nearest" });
        isAsking = true;
    }

    function close(): void {
        isAsking = false;
        place = null;
    }

    // the first element in a row is as wide as its hover color, the row may not be
    function measure({ rowId, side }: InsertPlace): Line | null {
        const row = document.getElementById(`row-${rowId}`);
        if (row === null) {
            return null; // behind "Show more"
        }
        const { left, width } = (row.firstElementChild ?? row).getBoundingClientRect();
        const block = row.parentElement?.localName === "section" ? row.parentElement : row; // with its own rows
        const { top, bottom } = block.getBoundingClientRect();
        const areaRect = area.getBoundingClientRect();
        return { top: (side === "above" ? top : bottom) - areaRect.top, left: left - areaRect.left, width };
    }
</script>

<!-- one line for the whole form, only while the menu of types is open -->
<div bind:this={area} class="pointer-events-none absolute inset-0 z-10">
    {#if line !== null}
        <div class="absolute" style:top={`${line.top}px`} style:left={`${line.left}px`} style:width={`${line.width}px`}>
            <!-- starts at the drag handle, as the hover color of a row does -->
            <div class="bg-ring absolute -top-px right-0 -left-4 h-0.5"></div>
            <!-- in one column with the dots of the drag handle -->
            <span
                bind:this={mark}
                class="bg-primary text-primary-foreground absolute -top-2.25 -left-4.5 grid size-4.5 place-items-center rounded-full"
                data-insert-mark
            >
                <PlusIcon class="size-3" />
            </span>
        </div>
    {/if}
</div>
<Menu anchor={isAsking ? (mark ?? null) : null} {groups} onClose={close} />
