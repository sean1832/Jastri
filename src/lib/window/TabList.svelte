<script lang="ts">
    import { findMovedIndex } from "../form/drop-place";
    import { findScrollSpeed } from "../form/edge-scroll";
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
        /** Index of the tab afterwards. */
        readonly index: number;
        /** Distance of the line from the first tab, in pixels. */
        readonly lineLeft: number;
    }

    const MAIN_BUTTON = 0;
    const DRAG_START_PIXELS = 4;
    const LINE_PIXELS = 2;

    let { files, shownFile, onShow, onClose, onReorder }: Props = $props();

    let bar: HTMLElement;
    let drag = $state.raw<Drag | null>(null);
    let target = $state.raw<DropTarget | null>(null); // null where the tab would stay in place

    const isMoving = $derived(drag?.isMoving === true);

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
        const { file } = drag;
        if (isMoving) {
            updateTarget(); // the pointer may have moved since the last frame
        }
        const index = target?.index;
        cancelDrag();
        if (index !== undefined) {
            onReorder(file, index);
        }
    }

    function cancelDrag(): void {
        drag = null;
        target = null;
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
        const index = files.indexOf(file);
        if (index === -1) {
            cancelDrag(); // the tab is gone
            return;
        }
        const tabRects = [...bar.querySelectorAll("[data-tab]")].map((tab) => tab.getBoundingClientRect());
        const placeIndex = tabRects.filter(({ left, width }) => left + width / 2 <= pointer.x).length;
        const newIndex = findMovedIndex(index, placeIndex);
        if (newIndex === index) {
            target = null;
            return;
        }
        const edgeX = tabRects[placeIndex]?.left ?? tabRects[tabRects.length - 1].right;
        const lineLeft = edgeX - bar.getBoundingClientRect().left + bar.scrollLeft - LINE_PIXELS / 2;
        const lineLeftMax = bar.scrollWidth - LINE_PIXELS; // past it, the line would make the bar scroll further
        target = { index: newIndex, lineLeft: Math.min(Math.max(lineLeft, 0), lineLeftMax) };
    }
</script>

<svelte:window
    onpointermove={moveDrag}
    onpointerup={endDrag}
    onpointercancel={cancelDrag}
    onkeydowncapture={runKey}
    oncontextmenucapture={blockMenu}
/>

<!-- lies over the bar line, which the tab on screen then covers -->
<nav
    bind:this={bar}
    class="relative -mb-px flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
    aria-label="Open files"
    onwheel={scrollSideways}
    onlostpointercapture={cancelDrag}
>
    {#each files as file (file)}
        <Tab
            {file}
            folderHint={findHint(file)}
            isShown={file === shownFile}
            onPress={(event, tab) => startDrag(file, tab, event)}
            onShow={() => onShow(file)}
            onClose={() => onClose(file)}
        />
    {/each}
    {#if drag !== null && isMoving}
        <TabGhost
            file={drag.file}
            folderHint={findHint(drag.file)}
            left={drag.tabBox.left + drag.pointer.x - drag.start.x}
            top={drag.tabBox.top + drag.pointer.y - drag.start.y}
            width={drag.tabBox.width}
            height={drag.tabBox.height}
        />
    {/if}
    {#if target !== null}
        <!-- over the ghost, which would hide it -->
        <div
            class="bg-ring pointer-events-none absolute inset-y-0 z-50"
            style:left={`${target.lineLeft}px`}
            style:width={`${LINE_PIXELS}px`}
            data-drop-line
        ></div>
    {/if}
</nav>
