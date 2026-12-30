<script lang="ts">
    import GripVerticalIcon from "@lucide/svelte/icons/grip-vertical";
    import { findParent } from "../document/edits";
    import type { Entry, JsonValue } from "../document/value";
    import { findDropPlace, findMovedIndex } from "./drop-place";
    import type { RowBox } from "./drop-place";
    import { findScrollSpeed } from "./edge-scroll";

    interface Props {
        /** Root value of the rows. The element around this component holds them. */
        root: JsonValue;
        /** Whether the structure is locked. Only items can then move. */
        isLocked: boolean;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Receives the id of the value in the dropped row, and its new place in its object or list. */
        onMove: (valueId: number, index: number) => void;
    }

    /** Part of the form, in pixels from its upper left corner. */
    interface Box {
        readonly top: number;
        readonly left: number;
        readonly width: number;
        readonly height: number;
    }

    interface PointedRow {
        readonly valueId: number;
        readonly box: Box;
    }

    interface Drag {
        readonly valueId: number;
        /** Distance of the press from the top of the window, in pixels. */
        readonly startY: number;
        /** Distance of the pointer from the top of the window, in pixels. */
        readonly pointerY: number;
        /** False for a press that has not moved yet, which can still be a click. */
        readonly isMoving: boolean;
    }

    /** What a drag shows. */
    interface DragView {
        /** The dragged row, with everything that is open inside it. */
        readonly source: Box;
        /** Place of the drop indicator, in pixels from the top of the form. Null where the row would stay in place. */
        readonly indicatorTop: number | null;
        /** Index that the row gets. */
        readonly index: number;
    }

    const DRAG_START_PIXELS = 4;
    const RIGHT_EDGE_PIXELS = 40; // from the right of the form, where every row reaches, however deep it is

    let { root, isLocked, page, onMove }: Props = $props();

    let area: HTMLElement;
    let pointed = $state.raw<PointedRow | null>(null); // only a row that can move
    let pointedId: number | null = null; // any row
    let isBeside = $state(false); // the pointer is on the handle or left of it, not on the row itself
    let drag = $state.raw<Drag | null>(null);
    let view = $state.raw<DragView | null>(null);

    const isMoving = $derived(drag?.isMoving === true);
    const draggedId = $derived(drag?.valueId ?? null);
    const indexes = $derived.by(() => {
        const entries = draggedId === null ? [] : findSiblings(draggedId);
        return new Map(entries.map(({ value }, index) => [value.id, index]));
    });

    // the rows may have moved, the next move of the pointer finds the row again
    $effect(() => {
        void root;
        if (draggedId === null) {
            pointed = null;
            pointedId = null;
        }
    });

    // also while the pointer rests, as the page scrolls under it
    $effect(() => {
        if (!isMoving) {
            return;
        }
        let lastTime = performance.now();
        let frame = requestAnimationFrame(function step(time) {
            scrollPage(time - lastTime);
            lastTime = time;
            updateView();
            frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    });

    // none for a row that must stay in its place
    function findSiblings(valueId: number): readonly Entry[] {
        const container = findParent(root, valueId);
        if (container?.kind === "list") {
            return container.items;
        }
        return container === undefined || isLocked ? [] : container.fields;
    }

    // a block is as high as all its rows. The first element in a row is as wide as its hover color, the row may not be
    function measure(block: Element, row: Element): Box {
        const { top, height } = block.getBoundingClientRect();
        const { left, width } = (row.firstElementChild ?? row).getBoundingClientRect();
        const areaRect = area.getBoundingClientRect();
        return { top: top - areaRect.top, left: left - areaRect.left, width, height };
    }

    function followPointer({ target, clientX, clientY, buttons, pointerType }: PointerEvent): void {
        if (drag !== null || buttons !== 0 || pointerType === "touch" || !(target instanceof Element)) {
            return;
        }
        const ownRow = findFormRow(target);
        isBeside = ownRow === null;
        if (area.contains(target)) {
            return; // on the handle
        }
        const row = ownRow ?? (page?.contains(target) === true ? findRowBeside(clientX, clientY) : null);
        const valueId = readRowId(row);
        if (valueId === pointedId) {
            return;
        }
        pointedId = valueId;
        pointed = null;
        if (row !== null && valueId !== null && findSiblings(valueId).length > 1) {
            pointed = { valueId, box: measure(row, row) };
        }
    }

    // the space left of a row belongs to it, so the handle is there before the pointer is
    function findRowBeside(x: number, y: number): Element | null {
        const rightX = area.getBoundingClientRect().right - RIGHT_EDGE_PIXELS;
        for (const element of document.elementsFromPoint(rightX, y)) {
            const row = findFormRow(element);
            if (row !== null) {
                return x < row.getBoundingClientRect().left ? row : null;
            }
        }
        return null;
    }

    function findFormRow(element: Element): Element | null {
        const row = element.closest("[id^=row-]");
        return area.parentElement?.contains(row) === true ? row : null;
    }

    function leaveWindow({ relatedTarget }: PointerEvent): void {
        if (relatedTarget === null && drag === null) {
            pointed = null;
            pointedId = null;
        }
    }

    function startDrag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.button !== 0 || pointed === null) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        drag = { valueId: pointed.valueId, startY: event.clientY, pointerY: event.clientY, isMoving: false };
    }

    function moveDrag({ clientY }: PointerEvent): void {
        if (drag === null) {
            return;
        }
        const hasMoved = Math.abs(clientY - drag.startY) >= DRAG_START_PIXELS;
        drag = { ...drag, pointerY: clientY, isMoving: drag.isMoving || hasMoved };
    }

    // a click only selects the row
    function endDrag(): void {
        if (drag === null) {
            return;
        }
        const { valueId } = drag;
        if (isMoving) {
            updateView(); // the pointer may have moved since the last frame
        }
        const index = view?.indicatorTop == null ? null : view.index;
        cancelDrag();
        document.getElementById(`row-${valueId}`)?.focus({ preventScroll: true });
        if (index !== null) {
            onMove(valueId, index);
        }
    }

    function cancelDrag(): void {
        drag = null;
        view = null;
    }

    // typing or an undo would change the rows under the drag
    function runKey(event: KeyboardEvent): void {
        if (drag === null) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") {
            cancelDrag();
        }
    }

    function scrollPage(passedMilliseconds: number): void {
        if (page === undefined || drag === null) {
            return;
        }
        const { top, bottom } = page.getBoundingClientRect();
        const speed = findScrollSpeed(drag.pointerY, top, bottom);
        if (speed !== 0) {
            page.scrollBy({ top: (speed * passedMilliseconds) / 1000 });
        }
    }

    function updateView(): void {
        const row = document.getElementById(`row-${draggedId}`);
        const index = draggedId === null ? undefined : indexes.get(draggedId);
        if (drag === null || row === null || index === undefined) {
            cancelDrag(); // the row is gone
            return;
        }
        const block = findBlock(row);
        const place = findDropPlace(findSiblingBoxes(block), drag.pointerY);
        const movedIndex = place === undefined ? index : findMovedIndex(index, place.index);
        const areaTop = area.getBoundingClientRect().top;
        view = {
            source: measure(block, row),
            indicatorTop: place === undefined || movedIndex === index ? null : place.y - areaTop,
            index: movedIndex,
        };
    }

    // an object or list has a section around its heading and its own rows
    function findBlock(row: HTMLElement): Element {
        const parent = row.parentElement;
        return parent?.localName === "section" ? parent : row;
    }

    // from the page and not from the entries, as a long list draws only some of them
    function findSiblingBoxes(block: Element): RowBox[] {
        const boxes: RowBox[] = [];
        for (const sibling of block.parentElement?.children ?? []) {
            const valueId = readRowId(sibling) ?? readRowId(sibling.firstElementChild);
            const index = valueId === null ? undefined : indexes.get(valueId);
            if (index !== undefined) {
                const { top, bottom } = sibling.getBoundingClientRect();
                boxes.push({ index, top, bottom });
            }
        }
        return boxes;
    }

    function readRowId(element: Element | null): number | null {
        return element?.id.startsWith("row-") === true ? Number(element.id.slice("row-".length)) : null;
    }
</script>

<svelte:window onpointermove={followPointer} onpointerout={leaveWindow} onkeydowncapture={runKey} />

<!-- one handle for the whole form. One in every row makes a long list slow to draw -->
<div bind:this={area} class="pointer-events-none absolute inset-0">
    {#if view !== null}
        <div
            class="bg-background/60 absolute"
            style:top={`${view.source.top}px`}
            style:left={`${view.source.left}px`}
            style:width={`${view.source.width}px`}
            style:height={`${view.source.height}px`}
        ></div>
        {#if view.indicatorTop !== null}
            <div
                class="bg-ring absolute h-0.5 -translate-y-1/2 rounded-full"
                style:top={`${view.indicatorTop}px`}
                style:left={`${view.source.left}px`}
                style:width={`${view.source.width}px`}
            ></div>
        {/if}
    {/if}
    {#if pointed !== null}
        <div
            class="absolute"
            style:top={`${pointed.box.top}px`}
            style:left={`${pointed.box.left}px`}
            style:width={`${pointed.box.width}px`}
            style:height={`${pointed.box.height}px`}
        >
            <!-- between the guide lines, and next to the row so the pointer never leaves both. Alt+Up and Alt+Down are its keys -->
            <div
                role="presentation"
                class="text-muted-foreground hover:text-foreground pointer-events-auto absolute inset-y-0 -left-4 w-4 cursor-grab touch-none active:cursor-grabbing"
                data-tooltip="Drag to move"
                onpointerdown={startDrag}
                onpointermove={moveDrag}
                onpointerup={endDrag}
                onlostpointercapture={cancelDrag}
                onmousedown={(event) => event.preventDefault()}
            >
                <!-- as high as a row of one line -->
                <div class="flex h-9 items-center">
                    <GripVerticalIcon class="size-3.5" />
                </div>
            </div>
            <!-- takes the hover color of the row on to the handle, and behind the row while the pointer is not on it -->
            <div
                class={[
                    "bg-accent absolute inset-y-0 -left-4 -z-10",
                    isBeside ? "right-0 rounded-sm" : "w-4 rounded-l-sm",
                ]}
            ></div>
        </div>
    {/if}
</div>
