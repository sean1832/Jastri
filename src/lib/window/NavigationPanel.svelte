<script lang="ts">
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import type { ValuePlace } from "../document/value-range";
    import { focusFirst } from "../form/focus";
    import type { OpenFile } from "./open-file.svelte";
    import Outline from "./Outline.svelte";
    import TemplateList from "./TemplateList.svelte";

    interface Props {
        /** File on screen. */
        file: OpenFile;
        /** Width in pixels. */
        width: number;
        /** Look for values that could follow the template on screen. */
        onFindMatches: () => void;
        /** Receives an object or list of the outline, to show in the form. */
        onGoTo: (place: ValuePlace) => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
    }

    const MIN_WIDTH_PIXELS = 160;
    const MAX_WIDTH_PIXELS = 480;

    let { file, width, onFindMatches, onGoTo, onResize }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window

    const hasDraft = $derived(file.draft !== null);

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "Escape") {
            return;
        }
        event.preventDefault();
        void focusFirst(`row-${file.selectedId}`, `add-${file.pageRoot.id}`);
    }

    function resize(newWidth: number): void {
        draggedWidth = null;
        onResize(newWidth);
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    id="navigation"
    aria-label="Outline and templates"
    class="bg-sidebar text-sidebar-foreground border-sidebar-border relative min-w-40 border-r"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <div class={["flex h-full flex-col transition-opacity", hasDraft && "opacity-50 delay-800"]} inert={hasDraft}>
        <div class="min-h-0 flex-1 overflow-auto py-2">
            <Outline {file} {onGoTo} />
        </div>
        <div class="border-sidebar-border max-h-2/5 shrink-0 overflow-auto border-t py-2">
            <TemplateList {file} {onFindMatches} />
        </div>
    </div>
    <ResizeHandle
        label="Width of the outline and templates"
        edge="right"
        width={shownWidth}
        minWidth={MIN_WIDTH_PIXELS}
        maxWidth={MAX_WIDTH_PIXELS}
        onDrag={(newWidth) => (draggedWidth = newWidth)}
        onResize={resize}
    />
</aside>
