<script lang="ts">
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import JsonView from "../json-view/JsonView.svelte";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        file: OpenFile;
        /** Part of the width that the column takes beside the form, in (0, 1). */
        widthFraction: number;
        /** Receives the new part of the width. */
        onResize: (widthFraction: number) => void;
    }

    // the smallest window has room for both and the side panel
    const MIN_WIDTH_PIXELS = 180;
    const FORM_MIN_WIDTH_PIXELS = 240;

    let { file, widthFraction, onResize }: Props = $props();

    let column = $state.raw<HTMLElement>();
    let draggedFraction = $state<number | null>(null);
    let shownWidth = $state(0);
    let fullWidth = $state(0); // of the form and the column

    const isBesideForm = $derived(file.view === "both");

    // the element around both columns belongs to the form
    $effect(() => {
        const parent = column?.parentElement;
        if (parent == null) {
            return;
        }
        const observer = new ResizeObserver(() => {
            fullWidth = parent.clientWidth;
        });
        observer.observe(parent);
        return () => observer.disconnect();
    });

    function resize(width: number): void {
        draggedFraction = null;
        onResize(width / fullWidth);
    }
</script>

<section
    bind:this={column}
    bind:offsetWidth={shownWidth}
    aria-label="JSON"
    class={["relative min-w-45", isBesideForm ? "border-l" : "flex-1"]}
    style:width={isBesideForm ? `${(draggedFraction ?? widthFraction) * 100}%` : null}
>
    {#if isBesideForm}
        <ResizeHandle
            label="Width of the JSON"
            width={shownWidth}
            minWidth={MIN_WIDTH_PIXELS}
            maxWidth={fullWidth - FORM_MIN_WIDTH_PIXELS}
            onDrag={(width) => (draggedFraction = width / fullWidth)}
            onResize={resize}
        />
    {/if}
    <JsonView
        label={`JSON of ${file.name}`}
        content={file.document}
        topOffset={file.jsonTopOffset}
        onScroll={(topOffset) => (file.jsonTopOffset = topOffset)}
    />
</section>
