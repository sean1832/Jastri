<script lang="ts">
    import GripVerticalIcon from "@lucide/svelte/icons/grip-vertical";
    import type { SvelteSet } from "svelte/reactivity";
    import { findParent } from "../document/edits";
    import { isPrimitive } from "../document/value";
    import type { Entry, JsonValue, ListValue, ObjectValue } from "../document/value";
    import { findDropPlace, findMovedIndex, findPointedBox } from "./drop-place";
    import type { DropPlace, RowBox, RowGroup } from "./drop-place";
    import { findScrollSpeed } from "./edge-scroll";
    import type { PastePlace } from "./paste-place";

    interface Props {
        /** Root value of the rows. The element around this component holds them. */
        root: JsonValue;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Tells whether an object or list takes a value. For the one that holds it, whether the value can move. */
        takesDrop: (containerId: number, value: JsonValue) => boolean;
        /** Receives the id of the value in the dropped row, and its new place. The index counts without that row. */
        onDrop: (valueId: number, place: PastePlace) => void;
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

    /** Field or item that is dragged. */
    interface DraggedEntry {
        /** Object or list that holds it. */
        readonly source: ObjectValue | ListValue;
        readonly index: number;
        readonly value: JsonValue;
    }

    /** What a drag shows. */
    interface DragView {
        /** The dragged row, with everything that is open inside it. */
        readonly source: Box;
        /** Null where the row would stay in place. */
        readonly target: DropTarget | null;
    }

    /** Where the row would land. */
    interface DropTarget {
        readonly place: PastePlace;
        readonly indicator: Omit<Box, "height">;
        /** The object or list that takes the row. Undefined for the one that holds it, and for the root. */
        readonly container?: Box;
    }

    /** An object or list on screen, with the element around its rows. */
    interface OpenContainer {
        readonly container: ObjectValue | ListValue;
        readonly rows: Element;
    }

    /** A closed object or list under the pointer. */
    interface Hold {
        readonly valueId: number;
        readonly startedAt: number;
    }

    const DRAG_START_PIXELS = 4;
    const HOLD_MILLISECONDS = 600; // before a closed object or list opens
    const RIGHT_EDGE_PIXELS = 40; // from the right of the form, where every row reaches, however deep it is

    let { root, openIds, page, takesDrop, onDrop }: Props = $props();

    let area: HTMLElement;
    let pointed = $state.raw<PointedRow | null>(null); // only a row that can move
    let pointedId: number | null = null; // any row
    let isBeside = $state(false); // the pointer is on the handle or left of it, not on the row itself
    let drag = $state.raw<Drag | null>(null);
    let view = $state.raw<DragView | null>(null);
    let hold: Hold | null = null;

    const indexMaps = new WeakMap<ObjectValue | ListValue, ReadonlyMap<number, number>>(); // for every frame of a drag

    const isMoving = $derived(drag?.isMoving === true);
    const draggedId = $derived(drag?.valueId ?? null);
    const handleId = $derived(pointed?.valueId ?? null);
    const dragged = $derived.by((): DraggedEntry | undefined => {
        const source = draggedId === null ? undefined : findParent(root, draggedId);
        if (draggedId === null || source === undefined) {
            return undefined;
        }
        const index = findIndexes(source).get(draggedId) ?? -1;
        return { source, index, value: getEntries(source)[index].value };
    });

    // the rows may have moved, the next move of the pointer finds the row again
    $effect(() => {
        void root;
        if (draggedId === null) {
            pointed = null;
            pointedId = null;
        }
    });

    // the user can drag a tall text box higher
    $effect(() => {
        const row = document.getElementById(`row-${handleId}`);
        if (handleId === null || row === null) {
            return;
        }
        const observer = new ResizeObserver(() => (pointed = { valueId: handleId, box: measure(row, row) }));
        observer.observe(row);
        return () => observer.disconnect();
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
            openHeld(time);
            frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    });

    function canMove(valueId: number): boolean {
        const source = findParent(root, valueId);
        const entry = source && getEntries(source).find(({ value }) => value.id === valueId);
        return source !== undefined && entry !== undefined && takesDrop(source.id, entry.value);
    }

    function getEntries(container: ObjectValue | ListValue): readonly Entry[] {
        return container.kind === "object" ? container.fields : container.items;
    }

    function findIndexes(container: ObjectValue | ListValue): ReadonlyMap<number, number> {
        let indexes = indexMaps.get(container);
        if (indexes === undefined) {
            indexes = new Map(getEntries(container).map(({ value }, index) => [value.id, index]));
            indexMaps.set(container, indexes);
        }
        return indexes;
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
        if (row !== null && valueId !== null && canMove(valueId)) {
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
        const place = view?.target?.place;
        cancelDrag();
        document.getElementById(`row-${valueId}`)?.focus({ preventScroll: true });
        if (place !== undefined) {
            onDrop(valueId, place);
        }
    }

    function cancelDrag(): void {
        drag = null;
        view = null;
        hold = null;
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

    // a right-click with the other button still down
    function blockMenu(event: MouseEvent): void {
        if (drag !== null) {
            event.preventDefault();
            event.stopPropagation();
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
        if (drag === null || row === null || dragged === undefined) {
            cancelDrag(); // the row is gone
            return;
        }
        const source = measure(findBlock(row), row);
        const place = findDropPlace(findGroups(dragged, row, drag.pointerY), drag.pointerY);
        view = { source, target: place === undefined ? null : buildTarget(place, dragged, source) };
    }

    // null where the row would stay in place
    function buildTarget(place: DropPlace, { source, index }: DraggedEntry, sourceBox: Box): DropTarget | null {
        const { containerId, y } = place;
        const isInSource = containerId === source.id;
        const newIndex = isInSource ? findMovedIndex(index, place.index) : place.index;
        if (isInSource && newIndex === index) {
            return null;
        }
        const heading = document.getElementById(`row-${containerId}`); // none for the root
        const areaRect = area.getBoundingClientRect();
        const left = isInSource ? sourceBox.left : findRowsLeft(containerId) - areaRect.left;
        return {
            place: { containerId, index: newIndex },
            // every row reaches the same right edge
            indicator: { top: y - areaRect.top, left, width: sourceBox.left + sourceBox.width - left },
            container: isInSource || heading === null ? undefined : measure(findBlock(heading), heading),
        };
    }

    // an object without an Add button has rows
    function findRowsLeft(containerId: number): number {
        const heading = document.getElementById(`row-${containerId}`);
        const rows = heading === null ? area.parentElement : heading.nextElementSibling;
        const row = rows?.querySelector("[id^=row-]");
        const edge = document.getElementById(`add-${containerId}`) ?? row?.firstElementChild ?? area;
        return edge.getBoundingClientRect().left;
    }

    // from the root inwards, only along the rows under the pointer, as measuring every open row is slow
    function findGroups(draggedEntry: DraggedEntry, draggedRow: Element, pointerY: number): RowGroup[] {
        const { source, value: draggedValue } = draggedEntry;
        const groups: RowGroup[] = [];
        let heldId: number | null = null;
        let next = findRootContainer();
        while (next !== undefined) {
            const { container } = next;
            const group = measureGroup(next);
            if (takesDrop(container.id, draggedValue)) {
                groups.push(group);
            }
            const pointedBox = findPointedBox(group.boxes, pointerY);
            const value = pointedBox && getEntries(container)[pointedBox.index].value;
            const canEnter = value !== undefined && value !== draggedValue;
            next = canEnter ? findOpenContainer(value) : undefined;
            if (canEnter && next === undefined && !isPrimitive(value) && isInMiddle(pointedBox, pointerY)) {
                heldId = value.id;
            }
        }
        updateHold(heldId);
        const ownRows = findBlock(draggedRow).parentElement;
        if (groups.length === 0 && ownRows !== null) {
            groups.push(measureGroup({ container: source, rows: ownRows })); // locked, and outside every such list
        }
        return groups;
    }

    function findRootContainer(): OpenContainer | undefined {
        const rows = area.parentElement;
        return isPrimitive(root) || rows === null ? undefined : { container: root, rows };
    }

    function findOpenContainer(value: JsonValue): OpenContainer | undefined {
        const rows = document.getElementById(`row-${value.id}`)?.nextElementSibling;
        if (isPrimitive(value) || !openIds.has(value.id) || rows == null) {
            return undefined;
        }
        return { container: value, rows };
    }

    // from the page and not from the entries, as a long list draws only some of them
    function measureGroup({ container, rows }: OpenContainer): RowGroup {
        const indexes = findIndexes(container);
        const boxes: RowBox[] = [];
        for (const block of rows.children) {
            const valueId = readRowId(block) ?? readRowId(block.firstElementChild);
            const index = valueId === null ? undefined : indexes.get(valueId);
            if (index !== undefined) {
                const { top, bottom } = block.getBoundingClientRect();
                boxes.push({ index, top, bottom });
            }
        }
        const end = document.getElementById(`add-${container.id}`)?.getBoundingClientRect();
        return {
            containerId: container.id,
            boxes,
            end: end && { index: getEntries(container).length, top: end.top },
        };
    }

    // an object or list has a section around its heading and its own rows
    function findBlock(row: Element): Element {
        const parent = row.parentElement;
        return parent?.localName === "section" ? parent : row;
    }

    // ============ opening ============

    // near its edges, the user puts the row above or below a closed object
    function isInMiddle(box: RowBox | undefined, pointerY: number): boolean {
        if (box === undefined) {
            return false;
        }
        const quarter = (box.bottom - box.top) / 4;
        return pointerY >= box.top + quarter && pointerY < box.bottom - quarter;
    }

    function updateHold(valueId: number | null): void {
        if (valueId === null) {
            hold = null;
            return;
        }
        if (hold?.valueId !== valueId) {
            hold = { valueId, startedAt: performance.now() };
        }
    }

    function openHeld(time: number): void {
        if (hold !== null && time - hold.startedAt >= HOLD_MILLISECONDS) {
            openIds.add(hold.valueId);
            hold = null;
        }
    }

    function readRowId(element: Element | null): number | null {
        return element?.id.startsWith("row-") === true ? Number(element.id.slice("row-".length)) : null;
    }
</script>

<svelte:window
    onpointermove={followPointer}
    onpointerout={leaveWindow}
    onkeydowncapture={runKey}
    oncontextmenucapture={blockMenu}
/>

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
        {#if view.target?.container !== undefined}
            <div
                class="bg-ring/10 absolute rounded-sm"
                style:top={`${view.target.container.top}px`}
                style:left={`${view.target.container.left}px`}
                style:width={`${view.target.container.width}px`}
                style:height={`${view.target.container.height}px`}
            ></div>
        {/if}
        {#if view.target !== null}
            <div
                class="bg-ring absolute h-0.5 -translate-y-1/2 rounded-full"
                style:top={`${view.target.indicator.top}px`}
                style:left={`${view.target.indicator.left}px`}
                style:width={`${view.target.indicator.width}px`}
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
                class="text-muted-foreground hover:text-foreground pointer-events-auto absolute inset-y-0 -left-4 flex w-4 cursor-grab touch-none items-center active:cursor-grabbing"
                data-tooltip="Drag to move"
                data-handle-of={pointed.valueId}
                onpointerdown={startDrag}
                onpointermove={moveDrag}
                onpointerup={endDrag}
                onlostpointercapture={cancelDrag}
                onmousedown={(event) => event.preventDefault()}
            >
                <GripVerticalIcon class="size-3.5" />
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
