<script lang="ts">
    interface Props {
        /** Name for screen readers. */
        label: string;
        /** Edge of the area that the handle is on. */
        edge?: "left" | "right";
        /** Width of the area, in pixels. */
        width: number;
        /** Smallest width, in pixels. */
        minWidth: number;
        /** Largest width, in pixels. */
        maxWidth: number;
        /** Receives the width in pixels while the handle is dragged. */
        onDrag: (width: number) => void;
        /** Receives the width in pixels once the user lets go, or presses an arrow key. */
        onResize: (width: number) => void;
    }

    interface Drag {
        readonly startX: number;
        readonly startWidth: number;
        /** Null until the pointer moves. */
        readonly newWidth: number | null;
    }

    const KEY_STEP_PIXELS = 20;

    let { label, edge = "left", width, minWidth, maxWidth, onDrag, onResize }: Props = $props();

    let drag = $state.raw<Drag | null>(null);

    function limit(newWidth: number): number {
        return Math.round(Math.min(maxWidth, Math.max(minWidth, newWidth)));
    }

    function startDrag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.button !== 0) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        drag = { startX: event.clientX, startWidth: width, newWidth: null };
    }

    function moveDrag(event: PointerEvent): void {
        if (drag === null) {
            return;
        }
        const moved = event.clientX - drag.startX;
        const newWidth = limit(drag.startWidth + (edge === "right" ? moved : -moved));
        drag = { ...drag, newWidth };
        onDrag(newWidth);
    }

    function endDrag(): void {
        const newWidth = drag?.newWidth ?? null;
        drag = null;
        if (newWidth !== null) {
            onResize(newWidth);
        }
    }

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
            return;
        }
        event.preventDefault();
        const growKey = edge === "right" ? "ArrowRight" : "ArrowLeft";
        const step = event.key === growKey ? KEY_STEP_PIXELS : -KEY_STEP_PIXELS;
        onResize(limit(width + step));
    }
</script>

<!-- https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/. A press leaves the focus in the box in use -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
    role="separator"
    aria-orientation="vertical"
    aria-label={label}
    aria-valuenow={width}
    aria-valuemin={minWidth}
    aria-valuemax={maxWidth}
    tabindex="0"
    class={[
        "group absolute inset-y-0 z-10 w-2.25 cursor-col-resize touch-none outline-none",
        edge === "right" ? "-right-0.75" : "-left-0.75",
    ]}
    data-dragged={drag !== null}
    onpointerdown={startDrag}
    onpointermove={moveDrag}
    onpointerup={endDrag}
    onpointercancel={endDrag}
    onmousedown={(event) => event.preventDefault()}
    onkeydown={runKey}
>
    <!-- waits a little, so it does not flash when the pointer only passes -->
    <div
        class={[
            "bg-ring h-full w-0.75 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-hover:delay-300 group-focus-visible:opacity-100 group-data-[dragged=true]:opacity-100 group-data-[dragged=true]:delay-0",
            edge === "right" ? "mr-0.25 ml-auto" : "ml-0.25",
        ]}
    ></div>
</div>
