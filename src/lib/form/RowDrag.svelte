<script lang="ts">
    import GripVerticalIcon from "@lucide/svelte/icons/grip-vertical";
    import { onDestroy, tick, untrack } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import type { MenuPoint } from "../controls/menu-point";
    import { findParent } from "../document/edits";
    import { isPrimitive } from "../document/value";
    import type { Entry, JsonValue, ListValue, ObjectValue } from "../document/value";
    import { findDropPlace, findMovedIndex, findPointedBox } from "./drop-place";
    import type { DropPlace, RowBox, RowGroup } from "./drop-place";
    import { findScrollSpeed } from "./edge-scroll";
    import type { PastePlace } from "./paste-place";
    import { RowLift } from "./row-lift";
    import { RowSlide } from "./row-slide";
    import type { PagePlace } from "./rows-between";

    interface Props {
        /** Root value of the rows. The element before this component holds them. */
        root: JsonValue;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Tells whether an object or list takes a value. For the one that holds it, whether the value can move. */
        takesDrop: (containerId: number, value: JsonValue) => boolean;
        /** Tells whether the menu of a row is open, by the ids of its object or list and of its value. */
        isMenuOpen: (containerId: number, valueId: number) => boolean;
        /** Receives the id of the value in the row whose handle was clicked, and the place of the dots. */
        onOpenMenu: (valueId: number, point: MenuPoint) => void;
        /** Runs when a row starts to move. */
        onPickUp: () => void;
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
        /** Object or list that holds it. */
        readonly containerId: number;
        readonly box: Box;
    }

    /** Point in the window, in pixels. */
    interface Point {
        readonly x: number;
        readonly y: number;
    }

    interface Drag {
        readonly valueId: number;
        /** Where the handle was pressed. */
        readonly start: Point;
        readonly pointer: Point;
        /** False for a press that has not moved yet, which can still be a click. */
        readonly isMoving: boolean;
        /** Whether the menu of the row was open. The press closes it, so a click must not open it again. */
        readonly closesMenu: boolean;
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
        /** Edge where the row lands. */
        readonly edge: DropPlace;
        /** Place of the row after the drop. Null where it would stay in place. */
        readonly place: PastePlace | null;
        /** Room between the other rows. */
        readonly slot: Box;
        /** The object or list that takes the row. Undefined for the one that holds it, and for the root. */
        readonly container?: Box;
    }

    /** The rows on the way to the pointer. */
    interface PointedRows {
        readonly groups: readonly RowGroup[];
        /** Closed object or list that the pointer is on. */
        readonly held?: HeldRow;
    }

    interface HeldRow {
        readonly valueId: number;
        readonly containerId: number;
        readonly index: number;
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

    let { root, openIds, page, takesDrop, isMenuOpen, onOpenMenu, onPickUp, onDrop }: Props = $props();

    let area: HTMLElement;
    let dots = $state.raw<HTMLElement>();
    let pointed = $state.raw<PointedRow | null>(null); // only a row that can move
    let pointedId: number | null = null; // any row
    let isBeside = $state(false); // the pointer is on the handle or left of it, not on the row itself
    let drag = $state.raw<Drag | null>(null);
    let view = $state.raw<DragView | null>(null);
    let hold: Hold | null = null;
    let lift: RowLift | null = null;
    let isLanding = false;

    const slide = new RowSlide();
    const openContainers = new Map<number, OpenContainer>(); // on the way to the pointer
    const indexMaps = new WeakMap<ObjectValue | ListValue, ReadonlyMap<number, number>>(); // for every frame of a drag

    const isMoving = $derived(drag?.isMoving === true);
    const hasOpenMenu = $derived(pointed !== null && isMenuOpen(pointed.containerId, pointed.valueId));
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
        if (untrack(() => draggedId) === null) {
            hideHandle();
        }
    });

    // the user can drag a tall text box higher
    $effect(() => {
        const row = document.getElementById(`row-${handleId}`);
        if (handleId === null || row === null) {
            return;
        }
        const observer = new ResizeObserver(() => (pointed = pointed && { ...pointed, box: measure(row, row) }));
        observer.observe(row);
        return () => observer.disconnect();
    });

    onDestroy(() => lift?.remove());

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

    // undefined for a row that cannot move
    function findSource(valueId: number): ObjectValue | ListValue | undefined {
        const source = findParent(root, valueId);
        const entry = source && getEntries(source).find(({ value }) => value.id === valueId);
        const canMove = source !== undefined && entry !== undefined && takesDrop(source.id, entry.value);
        return canMove ? source : undefined;
    }

    function getEntries(container: ObjectValue | ListValue): readonly Entry[] {
        return container.kind === "object" ? container.fields : container.items;
    }

    function hideHandle(): void {
        pointed = null;
        pointedId = null;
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
        if (hasOpenMenu) {
            return; // the handle shows which row the menu is for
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
        const source = valueId === null ? undefined : findSource(valueId);
        if (row !== null && valueId !== null && source !== undefined) {
            pointed = { valueId, containerId: source.id, box: measure(row, row) };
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
        if (relatedTarget === null && drag === null && !hasOpenMenu) {
            hideHandle();
        }
    }

    function startDrag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.button !== 0 || pointed === null || isLanding) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        const start = { x: event.clientX, y: event.clientY };
        drag = { valueId: pointed.valueId, start, pointer: start, isMoving: false, closesMenu: hasOpenMenu };
    }

    function moveDrag({ clientX, clientY, currentTarget }: PointerEvent & { currentTarget: HTMLElement }): void {
        if (drag === null) {
            return;
        }
        const { valueId, start } = drag;
        const hasMoved = Math.abs(clientY - start.y) >= DRAG_START_PIXELS;
        if (hasMoved && lift === null) {
            onPickUp();
            lift = pickUp(valueId, currentTarget);
        }
        drag = { ...drag, pointer: { x: clientX, y: clientY }, isMoving: drag.isMoving || hasMoved };
        lift?.follow(clientX - start.x, clientY - start.y);
    }

    function pickUp(valueId: number, handle: HTMLElement): RowLift | null {
        const row = document.getElementById(`row-${valueId}`);
        const form = area.parentElement;
        if (row === null || form === null) {
            return null;
        }
        return new RowLift(form, row, findBlock(row), handle);
    }

    function endDrag(): void {
        if (drag === null) {
            return;
        }
        const { valueId, closesMenu } = drag;
        if (!isMoving) {
            stopDrag();
            if (closesMenu) {
                document.getElementById(`row-${valueId}`)?.focus({ preventScroll: true });
            } else {
                openMenu(valueId);
            }
            return;
        }
        updateView(); // the pointer may have moved since the last frame
        const place = view?.place ?? null;
        const landed = stopDrag();
        void land(landed, valueId, () => {
            document.getElementById(`row-${valueId}`)?.focus({ preventScroll: true });
            if (place !== null) {
                onDrop(valueId, place);
            }
        });
    }

    function openMenu(valueId: number): void {
        if (dots !== undefined) {
            const box = dots.getBoundingClientRect(); // the handle can go to another row while the menu closes
            onOpenMenu(valueId, { getBoundingClientRect: () => box });
        }
    }

    // the row goes back to its place
    function cancelDrag(): void {
        if (drag !== null) {
            const { valueId } = drag;
            void land(stopDrag(), valueId);
        }
    }

    function stopDrag(): RowLift | null {
        const stopped = lift;
        if (isMoving) {
            hideHandle(); // the row lands somewhere else
        }
        drag = null;
        view = null;
        hold = null;
        lift = null;
        return stopped;
    }

    async function land(landed: RowLift | null, valueId: number, change?: () => void): Promise<void> {
        if (landed === null) {
            change?.();
            return;
        }
        isLanding = true;
        await landed.land(`row-${valueId}`, async () => {
            slide.clear();
            change?.();
            await tick();
        });
        isLanding = false;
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
        const speed = findScrollSpeed(drag.pointer.y, top, bottom);
        if (speed !== 0) {
            page.scrollBy({ top: (speed * passedMilliseconds) / 1000 });
        }
    }

    function updateView(): void {
        const row = document.getElementById(`row-${draggedId}`);
        if (drag === null || row === null || dragged === undefined || lift === null) {
            cancelDrag(); // the row is gone
            return;
        }
        const { groups, held } = findPointedRows(dragged, row, drag.pointer.y);
        const edge = findDropPlace(groups, drag.pointer.y);
        const isWaiting = held !== undefined && view !== null && isBesideHeld(view.edge, held, dragged);
        if (edge === undefined || isWaiting) {
            return; // the object to open must not slide away from the pointer
        }
        view = buildView(edge, dragged, row, lift);
    }

    function isBesideHeld(edge: DropPlace, held: HeldRow, { source, index }: DraggedEntry): boolean {
        if (edge.containerId !== held.containerId) {
            return false;
        }
        if (edge.containerId === source.id && findMovedIndex(index, edge.index) === index) {
            return Math.abs(held.index - index) === 1; // the row is in its place
        }
        return edge.index === held.index || edge.index === held.index + 1;
    }

    function buildView(edge: DropPlace, { source, index }: DraggedEntry, row: HTMLElement, lifted: RowLift): DragView {
        const { containerId } = edge;
        const block = findBlock(row);
        const sourceBox = { ...measure(block, row), height: lifted.heightPixels };
        const isInSource = containerId === source.id;
        const newIndex = isInSource ? findMovedIndex(index, edge.index) : edge.index;
        const target = findPagePlace(edge);
        if (target === null || block.parentElement === null || (isInSource && newIndex === index)) {
            slide.hide();
            return { edge, place: null, slot: sourceBox };
        }

        const areaRect = area.getBoundingClientRect();
        const { before } = target;
        const hasRowBelow = before instanceof HTMLElement && !before.contains(area);
        // an open object has a space below it, which the row lands after
        const edgeTop = (hasRowBelow ? findLayoutTop(before) : edge.y) - areaRect.top;
        const isDown = edgeTop > sourceBox.top;
        if (isDown) {
            const below = { parent: block.parentElement, before: block.nextElementSibling };
            slide.show(below, target, -lifted.roomPixels);
        } else {
            slide.show(target, { parent: block.parentElement, before: block }, lifted.roomPixels);
        }

        const left = isInSource ? sourceBox.left : findRowsLeft(containerId) - areaRect.left;
        const heading = document.getElementById(`row-${containerId}`); // none for the root
        const isMarked = !isInSource && heading !== null;
        return {
            edge,
            place: { containerId, index: newIndex },
            slot: {
                top: isDown ? edgeTop - lifted.roomPixels : edgeTop,
                left,
                width: sourceBox.left + sourceBox.width - left, // every row reaches the same right edge
                height: lifted.heightPixels,
            },
            container: isMarked ? measureGrown(heading, block, isDown, lifted.roomPixels) : undefined,
        };
    }

    // with the room for the row, unless the row comes from inside
    function measureGrown(heading: HTMLElement, draggedBlock: Element, isDown: boolean, roomPixels: number): Box {
        const block = findBlock(heading);
        const box = measure(block, heading);
        if (block.contains(draggedBlock)) {
            return box;
        }
        return { ...box, top: isDown ? box.top - roomPixels : box.top, height: box.height + roomPixels };
    }

    function findPagePlace({ containerId, index }: DropPlace): PagePlace<Element> | null {
        const container = openContainers.get(containerId);
        if (container === undefined) {
            return null;
        }
        const { rows } = container;
        const entries = getEntries(container.container);
        const row = document.getElementById(`row-${entries[index]?.value.id}`);
        if (row !== null) {
            return { parent: rows, before: findBlock(row) };
        }
        const rowAbove = document.getElementById(`row-${entries[index - 1]?.value.id}`);
        if (rowAbove !== null) {
            return { parent: rows, before: findBlock(rowAbove).nextElementSibling };
        }
        return { parent: rows, before: document.getElementById(`add-${containerId}`) };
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
    function findPointedRows(draggedEntry: DraggedEntry, draggedRow: HTMLElement, pointerY: number): PointedRows {
        const { source, value: draggedValue } = draggedEntry;
        const groups: RowGroup[] = [];
        let held: HeldRow | undefined;
        let next = findRootContainer();
        openContainers.clear();
        while (next !== undefined) {
            const { container } = next;
            const group = measureGroup(next);
            openContainers.set(container.id, next);
            if (takesDrop(container.id, draggedValue)) {
                groups.push(group);
            }
            const pointedBox = findPointedBox(group.boxes, pointerY);
            const value = pointedBox && getEntries(container)[pointedBox.index].value;
            const canEnter = value !== undefined && value !== draggedValue;
            next = canEnter ? findOpenContainer(value) : undefined;
            const isOnClosed = canEnter && next === undefined && !isPrimitive(value);
            if (pointedBox !== undefined && isOnClosed && isInMiddle(pointedBox, pointerY) && !hasMovedAway(value.id)) {
                held = { valueId: value.id, containerId: container.id, index: pointedBox.index };
            }
        }
        updateHold(held?.valueId ?? null);
        const ownRows = findBlock(draggedRow).parentElement;
        if (groups.length === 0 && ownRows !== null) {
            const own = { container: source, rows: ownRows };
            openContainers.set(source.id, own);
            groups.push(measureGroup(own)); // locked, and outside every such list
        }
        return { groups, held };
    }

    // the room for the row is under the pointer then
    function hasMovedAway(valueId: number): boolean {
        const row = document.getElementById(`row-${valueId}`);
        return row !== null && slide.isMoved(row);
    }

    function findRootContainer(): OpenContainer | undefined {
        const rows = area.previousElementSibling;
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
        let rowsParent: Element | null = null; // the same for all rows
        let rowsTop = 0;
        for (const block of rows.children) {
            const valueId = readRowId(block) ?? readRowId(block.firstElementChild);
            const index = valueId === null ? undefined : indexes.get(valueId);
            if (index === undefined || !(block instanceof HTMLElement)) {
                continue;
            }
            if (block.offsetParent !== rowsParent) {
                rowsParent = block.offsetParent;
                rowsTop = findLayoutTop(block) - block.offsetTop;
            }
            const top = rowsTop + block.offsetTop;
            boxes.push({ index, top, bottom: top + block.offsetHeight });
        }
        const end = document.getElementById(`add-${container.id}`);
        return {
            containerId: container.id,
            boxes,
            end: end === null ? undefined : { index: getEntries(container).length, top: findLayoutTop(end) },
        };
    }

    // distance from the top of the window without the slides, which getBoundingClientRect would count
    function findLayoutTop(element: HTMLElement): number {
        const form = area.parentElement;
        let top = form?.getBoundingClientRect().top ?? 0;
        let current: Element | null = element;
        while (current instanceof HTMLElement && current !== form) {
            top += current.offsetTop;
            current = current.offsetParent;
        }
        return top;
    }

    // an object or list has a section around its heading and its own rows
    function findBlock(row: HTMLElement): HTMLElement {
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
        {#if view.container !== undefined}
            <div
                class="bg-ring/10 absolute rounded-sm"
                style:top={`${view.container.top}px`}
                style:left={`${view.container.left}px`}
                style:width={`${view.container.width}px`}
                style:height={`${view.container.height}px`}
            ></div>
        {/if}
        <div
            class="bg-accent absolute rounded-sm transition-[top,left,width] duration-150 ease-out motion-reduce:transition-none"
            style:top={`${view.slot.top}px`}
            style:left={`${view.slot.left}px`}
            style:width={`${view.slot.width}px`}
            style:height={`${view.slot.height}px`}
            data-drop-slot
        ></div>
    {/if}
    {#if pointed !== null}
        <!-- stays on the page during a drag, as it holds the pointer -->
        <div
            class={["absolute", isMoving && "opacity-0"]}
            style:top={`${pointed.box.top}px`}
            style:left={`${pointed.box.left}px`}
            style:width={`${pointed.box.width}px`}
            style:height={`${pointed.box.height}px`}
        >
            <!-- between the guide lines, and next to the row so the pointer never leaves both. Alt+Up and Alt+Down are its keys, and Ctrl+. opens the menu -->
            <div
                role="presentation"
                class={[
                    "hover:text-foreground pointer-events-auto absolute inset-y-0 -left-4 flex w-4 cursor-grab touch-none items-center active:cursor-grabbing",
                    hasOpenMenu ? "text-foreground" : "text-muted-foreground",
                ]}
                data-tooltip="Drag to move, click for actions"
                data-handle-of={pointed.valueId}
                onpointerdown={startDrag}
                onpointermove={moveDrag}
                onpointerup={endDrag}
                onlostpointercapture={cancelDrag}
                onmousedown={(event) => event.preventDefault()}
            >
                <!-- as high as a row of one line, so the menu hangs from the dots in a tall row too -->
                <span bind:this={dots} class="flex h-7 items-center">
                    <GripVerticalIcon class="size-3.5" />
                </span>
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
