<script lang="ts">
    import { tick } from "svelte";
    import { slideFrom, slideOnto } from "../controls/motion";
    import { findMovedIndex } from "../form/drop-place";
    import { findScrollSpeed } from "../form/edge-scroll";
    import { findHiddenTabs } from "./hidden-tabs";
    import type { HiddenTabs } from "./hidden-tabs";
    import HiddenTabsMenu from "./HiddenTabsMenu.svelte";
    import type { OpenFile } from "./open-file.svelte";
    import { findFolderHint } from "./path-parts";
    import Tab from "./Tab.svelte";
    import TabGhost from "./TabGhost.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        onShow: (file: OpenFile) => void;
        onClose: (file: OpenFile) => void;
        /** Put a tab in another place. Receives its index afterwards. */
        onReorder: (file: OpenFile, index: number) => void;
    }

    interface Point {
        readonly x: number;
        readonly y: number;
    }

    interface Drag {
        readonly file: OpenFile;
        /** Tab in the window at the press, in pixels. */
        readonly tabBox: DOMRect;
        /** Press in the window, in pixels. */
        readonly start: Point;
        /** Pointer in the window, in pixels. */
        readonly pointer: Point;
        /** False for a press that has not moved yet, which can still be a click. */
        readonly isMoving: boolean;
    }

    /** Where the tab would land. */
    interface DropTarget {
        /** Index of the tab before. */
        readonly oldIndex: number;
        /** Index of the tab afterwards. The same one where it would stay in place. */
        readonly index: number;
        /** Distance of the room for the tab from the left of the bar, in pixels. */
        readonly slotLeft: number;
    }

    const MAIN_BUTTON = 0;
    const DRAG_START_PIXELS = 4;

    let { files, shownFile, onShow, onClose, onReorder }: Props = $props();

    let bar: HTMLElement;
    let drag = $state.raw<Drag | null>(null);
    let landing = $state.raw<Drag | null>(null); // dropped, its copy still slides to its place
    let target = $state.raw<DropTarget | null>(null);
    let ghost = $state.raw<HTMLElement>();
    let measuredWidth = 0; // of the bar, in pixels
    let hidden = $state.raw<HiddenTabs>({ before: [], after: [] });

    const isMoving = $derived(drag?.isMoving === true);
    const lifted = $derived(isMoving ? drag : landing);

    // also while the pointer rests, as the bar scrolls under it
    $effect(() => {
        if (!isMoving) {
            return;
        }
        let lastTime = performance.now();
        let frame = requestAnimationFrame(function step(time) {
            scrollBar(time - lastTime);
            lastTime = time;
            updateTarget();
            frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    });

    // a tab changes its width with its name, or with the folder beside it
    $effect(() => {
        void files;
        updateHidden(); // now, the list of hidden tabs may be open
        const observer = new ResizeObserver(followSize);
        observer.observe(bar);
        for (const tab of listTabs()) {
            observer.observe(tab);
        }
        return () => observer.disconnect();
    });

    // a smaller window, or the button for hidden tabs, takes room from the bar
    function followSize(): void {
        if (bar.clientWidth !== measuredWidth) {
            measuredWidth = bar.clientWidth;
            bar.querySelector("[data-shown=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        updateHidden();
    }

    function updateHidden(): void {
        const places = listTabs().map(({ offsetLeft, offsetWidth }) => ({ left: offsetLeft, width: offsetWidth }));
        hidden = findHiddenTabs(places, bar.scrollLeft, bar.clientWidth);
    }

    // a closed tab is gone before the bar is measured again
    function listFiles(indexes: readonly number[]): readonly OpenFile[] {
        return indexes.flatMap((index) => files[index] ?? []);
    }

    // the same as a click on the tab, which may be on screen already
    function showHidden(file: OpenFile): void {
        const tab = listTabs()[files.indexOf(file)];
        tab?.querySelector("button")?.focus({ preventScroll: true });
        onShow(file);
        tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    function findHint(file: OpenFile): string {
        if (file.place === null) {
            return "";
        }
        const otherFiles = files.filter((otherFile) => otherFile !== file);
        const otherPaths = otherFiles.flatMap(({ place }) => place?.path ?? []);
        return findFolderHint(file.place.path, otherPaths);
    }

    function scrollSideways(event: WheelEvent & { currentTarget: HTMLElement }): void {
        if (event.deltaX === 0) {
            event.currentTarget.scrollLeft += event.deltaY; // a mouse wheel only turns up and down
        }
    }

    // ============ drag ============

    function startDrag(file: OpenFile, tab: HTMLElement, event: PointerEvent): void {
        const { button, clientX, clientY, pointerType } = event;
        if (button !== MAIN_BUTTON || pointerType === "touch") {
            return; // a finger scrolls the bar
        }
        landing = null; // the last tab is in its place, only its copy still slides
        const start = { x: clientX, y: clientY };
        drag = { file, tabBox: tab.getBoundingClientRect(), start, pointer: start, isMoving: false };
    }

    function moveDrag({ clientX, clientY, buttons, pointerId }: PointerEvent): void {
        if (drag === null) {
            return;
        }
        if (buttons === 0) {
            cancelDrag(); // released where the page does not see it
            return;
        }
        const { file, start } = drag;
        const distance = Math.hypot(clientX - start.x, clientY - start.y);
        const isStart = !drag.isMoving && distance >= DRAG_START_PIXELS;
        drag = { ...drag, pointer: { x: clientX, y: clientY }, isMoving: drag.isMoving || isStart };
        if (isStart) {
            bar.setPointerCapture(pointerId); // not at the press, the tab would then get no click
            onShow(file);
        }
    }

    function endDrag(): void {
        if (drag === null) {
            return;
        }
        if (isMoving) {
            updateTarget(); // the pointer may have moved since the last frame
        }
        void land(target);
    }

    function cancelDrag(): void {
        void land(null);
    }

    // all tabs slide from where they look to be now. Without a target, the dragged one goes back to its place
    async function land(dropped: DropTarget | null): Promise<void> {
        const landed = drag;
        const wasMoving = isMoving;
        if (landed === null) {
            return;
        }
        const oldLefts = new Map(listTabs().map((tab) => [tab, tab.getBoundingClientRect().left]));
        drag = null;
        target = null;
        if (!wasMoving) {
            return; // a click
        }

        landing = landed;
        if (dropped !== null && dropped.index !== dropped.oldIndex) {
            onReorder(landed.file, dropped.index);
        }
        await tick();
        const tabs = listTabs();
        const boxes = tabs.map((tab) => tab.getBoundingClientRect());
        const landedIndex = files.indexOf(landed.file);
        for (const [index, tab] of tabs.entries()) {
            const distance = (oldLefts.get(tab) ?? boxes[index].left) - boxes[index].left;
            if (index !== landedIndex && Math.abs(distance) >= 1) {
                slideFrom(tab, distance, 0);
            }
        }
        if (ghost !== undefined && landedIndex !== -1) {
            await slideOnto(ghost, boxes[landedIndex]);
        }
        if (landing === landed) {
            landing = null;
        }
    }

    function listTabs(): HTMLElement[] {
        return [...bar.querySelectorAll<HTMLElement>("[data-tab]")];
    }

    function findShift(index: number): number | undefined {
        if (target === null || drag === null) {
            return undefined;
        }
        const { oldIndex, index: newIndex } = target;
        if (index > oldIndex && index <= newIndex) {
            return -drag.tabBox.width;
        }
        if (index < oldIndex && index >= newIndex) {
            return drag.tabBox.width;
        }
        return 0;
    }

    // a shortcut could close or add a tab under the drag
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

    function scrollBar(passedMilliseconds: number): void {
        if (drag === null) {
            return;
        }
        const { left, right } = bar.getBoundingClientRect();
        const speed = findScrollSpeed(drag.pointer.x, left, right);
        if (speed !== 0) {
            bar.scrollBy({ left: (speed * passedMilliseconds) / 1000 });
        }
    }

    function updateTarget(): void {
        if (drag === null) {
            return;
        }
        const { file, pointer } = drag;
        const oldIndex = files.indexOf(file);
        if (oldIndex === -1) {
            cancelDrag(); // the tab is gone
            return;
        }
        const tabs = listTabs();
        const barX = pointer.x - bar.getBoundingClientRect().left - bar.clientLeft + bar.scrollLeft;
        // the offsets do not count the slides, which would move the tabs under the pointer
        const placeIndex = tabs.filter(({ offsetLeft, offsetWidth }) => offsetLeft + offsetWidth / 2 <= barX).length;
        const index = findMovedIndex(oldIndex, placeIndex);
        if (index === target?.index) {
            return;
        }
        const { offsetLeft, offsetWidth } = tabs[index];
        const slotLeft = index > oldIndex ? offsetLeft + offsetWidth - tabs[oldIndex].offsetWidth : offsetLeft;
        target = { oldIndex, index, slotLeft };
    }
</script>

<svelte:window
    onpointermove={moveDrag}
    onpointerup={endDrag}
    onpointercancel={cancelDrag}
    onkeydowncapture={runKey}
    oncontextmenucapture={blockMenu}
/>

<nav
    bind:this={bar}
    class="relative isolate flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto pr-1 [&::-webkit-scrollbar]:hidden"
    aria-label="Open files"
    onscroll={updateHidden}
    onwheel={scrollSideways}
    onlostpointercapture={cancelDrag}
>
    {#each files as file, index (file)}
        <Tab
            {file}
            isFirst={index === 0}
            folderHint={findHint(file)}
            isShown={file === shownFile}
            isLifted={file === lifted?.file}
            shift={findShift(index)}
            onPress={(event, tab) => startDrag(file, tab, event)}
            onShow={() => onShow(file)}
            onClose={() => onClose(file)}
        />
    {/each}
    {#if drag !== null && target !== null}
        <div
            class="before:bg-accent pointer-events-none absolute inset-y-0 transition-[left] duration-150 ease-out before:absolute before:inset-x-1 before:inset-y-1 before:rounded-md motion-reduce:transition-none"
            style:left={`${target.slotLeft}px`}
            style:width={`${drag.tabBox.width}px`}
            data-drop-slot
        ></div>
    {/if}
    {#if lifted !== null}
        <TabGhost
            bind:element={ghost}
            file={lifted.file}
            folderHint={findHint(lifted.file)}
            left={lifted.tabBox.left + lifted.pointer.x - lifted.start.x}
            top={lifted.tabBox.top + lifted.pointer.y - lifted.start.y}
            width={lifted.tabBox.width}
            height={lifted.tabBox.height}
        />
    {/if}
</nav>
{#if hidden.before.length + hidden.after.length > 0}
    <HiddenTabsMenu
        filesBefore={listFiles(hidden.before)}
        filesAfter={listFiles(hidden.after)}
        {findHint}
        onShow={showHidden}
        {onClose}
    />
{/if}
