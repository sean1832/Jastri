<script lang="ts">
    import { twMerge } from "tailwind-merge";

    interface Props {
        /** Name for screen readers. */
        label: string;
        /** Edge of the area that the handle is on. */
        edge?: "left" | "right" | "top";
        /** Width of the area, or its height for the top edge, in pixels. */
        size: number;
        /** Smallest size, in pixels. */
        minSize: number;
        /** Largest size, in pixels. */
        maxSize: number;
        /** Receives the size in pixels while the handle is dragged. */
        onDrag: (size: number) => void;
        /** Receives the size in pixels once the user lets go, or presses an arrow key. */
        onResize: (size: number) => void;
        /** Class of the handle, such as another place. In the middle of the gap between two panels by default. */
        class?: string;
    }

    type Edge = NonNullable<Props["edge"]>;

    interface Drag {
        /** Place of the press along the way the handle moves, in pixels. */
        readonly start: number;
        readonly startSize: number;
        /** Null until the pointer moves. */
        readonly newSize: number | null;
    }

    const KEY_STEP_PIXELS = 20;
    const KEYS: Readonly<Record<Edge, { readonly grow: string; readonly shrink: string }>> = {
        left: { grow: "ArrowLeft", shrink: "ArrowRight" },
        right: { grow: "ArrowRight", shrink: "ArrowLeft" },
        top: { grow: "ArrowUp", shrink: "ArrowDown" },
    };
    const EDGE_LOOKS: Readonly<Record<Edge, string>> = {
        left: "inset-y-0 -left-1.75 w-2 cursor-col-resize",
        right: "inset-y-0 -right-1.75 w-2 cursor-col-resize",
        top: "inset-x-0 -top-1.75 h-2 cursor-row-resize",
    };

    let { label, edge = "left", size, minSize, maxSize, onDrag, onResize, class: className }: Props = $props();

    let drag = $state.raw<Drag | null>(null);

    function limit(newSize: number): number {
        return Math.round(Math.min(maxSize, Math.max(minSize, newSize)));
    }

    function findPlace({ clientX, clientY }: PointerEvent): number {
        return edge === "top" ? clientY : clientX;
    }

    function startDrag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.button !== 0) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        drag = { start: findPlace(event), startSize: size, newSize: null };
    }

    function moveDrag(event: PointerEvent): void {
        if (drag === null) {
            return;
        }
        const moved = findPlace(event) - drag.start;
        const newSize = limit(drag.startSize + (edge === "right" ? moved : -moved));
        drag = { ...drag, newSize };
        onDrag(newSize);
    }

    function endDrag(): void {
        const newSize = drag?.newSize ?? null;
        drag = null;
        if (newSize !== null) {
            onResize(newSize);
        }
    }

    function runKey(event: KeyboardEvent): void {
        const { grow, shrink } = KEYS[edge];
        if (event.key !== grow && event.key !== shrink) {
            return;
        }
        event.preventDefault();
        const step = event.key === grow ? KEY_STEP_PIXELS : -KEY_STEP_PIXELS;
        onResize(limit(size + step));
    }
</script>

<!-- https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/. A press leaves the focus in the box in use -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
    role="separator"
    aria-orientation={edge === "top" ? "horizontal" : "vertical"}
    aria-label={label}
    aria-valuenow={size}
    aria-valuemin={minSize}
    aria-valuemax={maxSize}
    tabindex="0"
    class={twMerge("group absolute z-10 grid touch-none place-items-center outline-none", EDGE_LOOKS[edge], className)}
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
            "bg-ring rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-hover:delay-300 group-focus-visible:opacity-100 group-data-[dragged=true]:opacity-100 group-data-[dragged=true]:delay-0",
            edge === "top" ? "h-0.5 w-full" : "h-full w-0.5",
        ]}
    ></div>
</div>
