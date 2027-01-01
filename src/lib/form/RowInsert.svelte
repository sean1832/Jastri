<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import { onDestroy, tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";
    import { findValue } from "../document/edits";
    import type { JsonValue } from "../document/value";
    import { findPlaceAtEdge } from "./insert-place";
    import type { InsertPlace, RowSide } from "./insert-place";
    import type { OpenRows } from "./row-clipboard";

    interface Props {
        /** Root value of the rows. The element around this component holds them. */
        root: JsonValue;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Rows on screen, by the id of their object or list. */
        openRows: ReadonlyMap<number, OpenRows>;
    }

    /** Line between two rows, in pixels from the upper left corner of the form. */
    interface Line {
        readonly top: number;
        readonly left: number;
        readonly width: number;
    }

    /** Half of a row under the pointer, with the place at its edge. Null where no value can be added. */
    interface PointedHalf {
        readonly valueId: number;
        readonly side: RowSide;
        readonly place: InsertPlace | null;
    }

    const WAIT_MILLISECONDS = 50; // the pointer often only passes
    const HANDLE_PIXELS = 16; // left of the row
    const NAME_PIXELS_MIN = 44; // the number of an item is narrow, its box starts here

    let { root, openIds, openRows }: Props = $props();

    let area: HTMLElement;
    let plus = $state.raw<HTMLButtonElement>();
    let place = $state.raw<InsertPlace | null>(null); // where the plus is
    let line = $state.raw<Line | null>(null);
    let isAsking = $state(false);
    let groups = $state.raw<MenuGroups>([]); // stays, as a closing menu still shows
    let pointed: PointedHalf | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const noun = $derived(place !== null && findValue(root, place.containerId)?.kind === "list" ? "item" : "field");

    // the rows may have moved, the next move of the pointer finds the place again. An open menu keeps its place
    $effect(() => {
        void root;
        void openIds.size;
        if (!isAsking) {
            hide();
            return;
        }
        line = place && measure(place);
    });

    onDestroy(() => clearTimeout(timer));

    /**
     * Show a place, and ask for the type of a new value there.
     *
     * @param newPlace - Place in an object or list that takes new values.
     */
    export async function ask(newPlace: InsertPlace): Promise<void> {
        hide();
        show(newPlace);
        await tick();
        plus?.scrollIntoView({ block: "nearest" });
        openMenu();
    }

    function openMenu(): void {
        if (place === null) {
            return;
        }
        groups = openRows.get(place.containerId)?.buildNewItems(place.index) ?? [];
        isAsking = true;
    }

    function toggleMenu(): void {
        if (isAsking) {
            isAsking = false;
            return;
        }
        openMenu();
    }

    function show(newPlace: InsertPlace): void {
        place = newPlace;
        line = measure(newPlace);
    }

    function hide(): void {
        clearTimeout(timer);
        timer = undefined;
        pointed = null;
        place = null;
    }

    function followPointer({ target, clientX, clientY, buttons, pointerType }: PointerEvent): void {
        const isOnPlus = target instanceof Node && area.contains(target);
        if (isAsking || isOnPlus || pointerType === "touch" || !(target instanceof Element)) {
            return;
        }
        const row = buttons === 0 ? findNamedRow(target, clientX) : null; // a pressed button may drag a row
        if (row === null) {
            hide();
            return;
        }
        const { top, bottom } = row.getBoundingClientRect();
        const valueId = Number(row.id.slice("row-".length));
        const side = clientY < (top + bottom) / 2 ? "above" : "below";
        if (pointed?.valueId === valueId && pointed.side === side) {
            return;
        }
        const newPlace = findPlaceAtEdge(root, valueId, side, (id) => openIds.has(id)) ?? null;
        const isOpenToNew = newPlace !== null && openRows.get(newPlace.containerId)?.takesNew() === true;
        pointed = { valueId, side, place: isOpenToNew ? newPlace : null };
        if (place !== null) {
            showPointed(); // already on screen, it only moves to the next edge
            return;
        }
        timer ??= setTimeout(showPointed, WAIT_MILLISECONDS);
    }

    function showPointed(): void {
        timer = undefined;
        if (pointed === null || pointed.place === null) {
            place = null;
            return;
        }
        show(pointed.place);
    }

    // only from the drag handle to the end of the name, so nothing gets in the way of the boxes
    function findNamedRow(target: Element, x: number): HTMLElement | null {
        const handle = target.closest("[data-handle-of]");
        const row =
            handle === null
                ? target.closest<HTMLElement>("[id^=row-]")
                : document.getElementById(`row-${handle.getAttribute("data-handle-of")}`);
        const name = row?.querySelector("[data-name]");
        if (row == null || name == null || area.parentElement?.contains(row) !== true) {
            return null;
        }
        const { left } = (row.firstElementChild ?? row).getBoundingClientRect();
        const end = Math.max(name.getBoundingClientRect().right, left + NAME_PIXELS_MIN);
        return x >= left - HANDLE_PIXELS && x <= end ? row : null;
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

    function leaveWindow({ relatedTarget }: PointerEvent): void {
        if (relatedTarget === null && !isAsking) {
            hide();
        }
    }
</script>

<svelte:window onpointermove={followPointer} onpointerout={leaveWindow} />

<!-- one plus for the whole form, as with the drag handle. Insert above and Insert below are its keys -->
<div bind:this={area} class="pointer-events-none absolute inset-0 z-10">
    {#if place !== null && line !== null}
        <div
            class="group/insert absolute"
            style:top={`${line.top}px`}
            style:left={`${line.left}px`}
            style:width={`${line.width}px`}
            data-asking={isAsking || undefined}
        >
            <!-- starts at the drag handle, as the hover color of a row does -->
            <div
                class="bg-ring absolute -top-px right-0 -left-4 h-0.5 opacity-0 group-hover/insert:opacity-100 group-data-asking/insert:opacity-100"
            ></div>
            <!-- in one column with the dots of the drag handle, and wider than its circle. Any taller, it would cover the dots -->
            <button
                bind:this={plus}
                type="button"
                class="pointer-events-auto absolute -top-2.5 -left-5 grid h-5 w-5.5 cursor-pointer place-items-center"
                data-tooltip={`Insert ${noun} here`}
                aria-label={`Insert ${noun} here`}
                aria-haspopup="menu"
                aria-expanded={isAsking}
                tabindex={-1}
                onmousedown={(event) => event.preventDefault()}
                onclick={toggleMenu}
            >
                <span
                    class="border-input bg-popover text-muted-foreground group-hover/insert:border-primary group-hover/insert:bg-primary group-hover/insert:text-primary-foreground group-data-asking/insert:border-primary group-data-asking/insert:bg-primary group-data-asking/insert:text-primary-foreground grid size-4.5 place-items-center rounded-full border"
                >
                    <PlusIcon class="size-3" />
                </span>
            </button>
        </div>
    {/if}
</div>
<Menu anchor={isAsking ? (plus ?? null) : null} {groups} onClose={() => (isAsking = false)} />
