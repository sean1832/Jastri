<script lang="ts">
    import { onDestroy } from "svelte";
    import Tooltip from "./Tooltip.svelte";

    const DELAY_MILLISECONDS = 400;

    interface ShownTooltip {
        readonly anchor: HTMLElement;
        readonly text: string;
        readonly keys?: string;
        readonly side: "top" | "left";
    }

    let shown = $state.raw<ShownTooltip | null>(null);

    let pointedAt: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isTabbing = false;

    onDestroy(hide);

    function findAnchor(target: EventTarget | null): HTMLElement | null {
        return target instanceof Element ? target.closest<HTMLElement>("[data-tooltip]") : null;
    }

    function show(anchor: HTMLElement): void {
        const { tooltip: text = "", tooltipKeys: keys, tooltipSide } = anchor.dataset;
        if (text === "" || !anchor.isConnected) {
            return;
        }
        if (keys !== undefined || !isReadable(anchor, text)) {
            const side = tooltipSide === "left" ? "left" : "top"; // above a choice in a list is another choice
            shown = { anchor, text, keys, side };
        }
    }

    function hide(): void {
        clearTimeout(timer);
        shown = null;
    }

    // the element shows the same text already, and none of it is cut off
    function isReadable(anchor: HTMLElement, text: string): boolean {
        const ownText = anchor instanceof HTMLInputElement ? anchor.value : anchor.textContent;
        return ownText.trim() === text && anchor.scrollWidth <= anchor.clientWidth;
    }

    function followPointer(event: PointerEvent): void {
        const anchor = event.pointerType === "touch" ? null : findAnchor(event.target);
        if (anchor === pointedAt) {
            return;
        }
        pointedAt = anchor;
        hide();
        if (anchor !== null) {
            timer = setTimeout(() => show(anchor), DELAY_MILLISECONDS);
        }
    }

    function leaveWindow(event: PointerEvent): void {
        if (event.relatedTarget === null) {
            pointedAt = null;
            hide();
        }
    }

    // only for Tab. A shortcut or a closing menu moves the focus too
    function followFocus(event: FocusEvent): void {
        const anchor = findAnchor(event.target);
        if (isTabbing && anchor !== null && anchor === event.target) {
            show(anchor);
        }
    }

    function runKey(event: KeyboardEvent): void {
        isTabbing = event.key === "Tab";
        hide();
    }

    // a drag may follow, and the tooltip would stay behind
    function runPress(): void {
        isTabbing = false;
        hide();
    }
</script>

<!-- one tooltip for the whole app. One around every button makes the form slow to draw -->
<svelte:window
    onpointerovercapture={followPointer}
    onpointeroutcapture={leaveWindow}
    onfocusincapture={followFocus}
    onkeydowncapture={runKey}
    onpointerdowncapture={runPress}
    onclickcapture={hide}
/>

{#if shown !== null}
    <Tooltip text={shown.text} keys={shown.keys} anchor={shown.anchor} side={shown.side} />
{/if}
