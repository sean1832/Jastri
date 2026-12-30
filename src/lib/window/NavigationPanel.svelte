<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { tick } from "svelte";
    import type { Snippet } from "svelte";
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import type { NavigationPart } from "../disk/panel-view";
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
        /** Parts that show their header only. */
        closedParts?: readonly NavigationPart[];
        /** Height of the templates below an open outline, in pixels. As high as they need by default. */
        templatesHeight?: number;
        /** Look for values that could follow the template on screen. */
        onFindMatches: () => void;
        /** Receives an object or list of the outline, to show in the form. */
        onGoTo: (place: ValuePlace) => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
        /** Receives the closed parts after the user opened or closed one. */
        onChangeParts: (closedParts: readonly NavigationPart[]) => void;
        /** Receives the new height of the templates, in pixels. */
        onResizeTemplates: (height: number) => void;
    }

    const MIN_WIDTH_PIXELS = 160;
    const MAX_WIDTH_PIXELS = 480;
    const MIN_PART_PIXELS = 90; // header and two lines
    const CLOSED_PART_PIXELS = 33; // header and the line above it
    const PARTS: readonly NavigationPart[] = ["outline", "templates"];
    const MOTION = "duration-150 ease-out motion-reduce:transition-none"; // as the views of VS Code

    let {
        file,
        width,
        closedParts = [],
        templatesHeight,
        onFindMatches,
        onGoTo,
        onResize,
        onChangeParts,
        onResizeTemplates,
    }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window
    let draggedHeight = $state<number | null>(null);
    let shownHeight = $state(0); // of the templates, less than asked for in a low window
    let panelHeight = $state(0);
    let panel: HTMLElement;
    let barlessParts = $state.raw<readonly NavigationPart[]>([]); // moving parts that would flash a scroll bar

    const hasDraft = $derived(file.draft !== null);
    const isOutlineOpen = $derived(!closedParts.includes("outline"));
    const isTemplateListOpen = $derived(!closedParts.includes("templates"));
    const pickedHeight = $derived(draggedHeight ?? templatesHeight); // undefined until the user picks one

    async function togglePart(part: NavigationPart): Promise<void> {
        const startHeights = PARTS.map((movingPart) => findBody(movingPart).clientHeight);
        const isClosed = closedParts.includes(part);
        onChangeParts(isClosed ? closedParts.filter((closedPart) => closedPart !== part) : [...closedParts, part]);
        await tick();

        const motions = panel.getAnimations({ subtree: true }); // none when the system asks for less motion
        const endHeights = measureEndHeights(motions);
        const newBarlessParts = PARTS.filter((movingPart, index) => {
            const contentHeight = findBody(movingPart).scrollHeight;
            const isFitting = contentHeight <= Math.max(startHeights[index], endHeights[index]);
            return isFitting || barlessParts.includes(movingPart); // turned back on the way
        });
        barlessParts = newBarlessParts;
        await Promise.allSettled(motions.map(({ finished }) => finished));
        if (barlessParts === newBarlessParts) {
            barlessParts = []; // else another toggle took over
        }
    }

    // a jump to the end and back, before anything is drawn
    function measureEndHeights(motions: readonly Animation[]): number[] {
        const currentTimes = motions.map(({ currentTime }) => currentTime);
        for (const motion of motions) {
            motion.currentTime = motion.effect?.getComputedTiming().endTime ?? 0;
        }
        const heights = PARTS.map((part) => findBody(part).clientHeight);
        for (const [index, motion] of motions.entries()) {
            motion.currentTime = currentTimes[index];
        }
        return heights;
    }

    function findBody(part: NavigationPart): HTMLElement {
        const body = document.getElementById(`navigation-${part}`);
        if (body === null) {
            throw new Error("Every part must be on the page.");
        }
        return body;
    }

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

    function resizeTemplates(newHeight: number): void {
        draggedHeight = null;
        onResizeTemplates(newHeight);
    }

    // a closed part has a height too, as a motion needs one at both ends
    function findTemplatesHeight(): string | null {
        if (pickedHeight === undefined) {
            return null;
        }
        return `${isTemplateListOpen ? pickedHeight : CLOSED_PART_PIXELS}px`;
    }

    function findTemplatesMaxHeight(): string {
        if (!isOutlineOpen) {
            return "100%";
        }
        return pickedHeight === undefined ? "40%" : `calc(100% - ${MIN_PART_PIXELS}px)`;
    }
</script>

{#snippet partContent(part: NavigationPart, label: string, isOpen: boolean, content: Snippet)}
    <h2>
        <button
            type="button"
            class="text-muted-foreground hover:text-foreground focus:bg-muted flex h-8 w-full cursor-pointer items-center px-2 text-xs"
            aria-expanded={isOpen}
            aria-controls={`navigation-${part}`}
            onclick={() => void togglePart(part)}
        >
            <span class="grid w-5 shrink-0 place-items-center">
                <ChevronRightIcon
                    class={["size-4 transition-transform data-[open=true]:rotate-90", MOTION]}
                    data-open={isOpen}
                />
            </span>
            <span class="truncate">{label}</span>
        </button>
    </h2>
    <!-- invisible, not removed, so that it keeps its opened lines. Turns invisible once the motion ends -->
    <div
        id={`navigation-${part}`}
        class={[
            "min-h-0 transition-[visibility]",
            MOTION,
            barlessParts.includes(part) ? "overflow-hidden" : "overflow-auto",
            !isOpen && "invisible",
        ]}
    >
        <div class="pb-2">
            {@render content()}
        </div>
    </div>
{/snippet}

{#snippet outline()}
    <Outline {file} isShown={isOutlineOpen} {onGoTo} />
{/snippet}

{#snippet templateList()}
    <TemplateList {file} {onFindMatches} />
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    id="navigation"
    aria-label="Outline and templates"
    class="relative min-w-40"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <div class="bg-background rounded-panel h-full overflow-hidden border">
        <div
            bind:this={panel}
            bind:clientHeight={panelHeight}
            class={["flex h-full flex-col transition-opacity", hasDraft && "opacity-50 delay-800"]}
            inert={hasDraft}
        >
            <div
                class={[
                    "grid min-h-8 shrink-0 basis-8 grid-rows-[auto_1fr] transition-[flex-grow]",
                    MOTION,
                    isOutlineOpen ? "grow" : "grow-0",
                ]}
            >
                {@render partContent("outline", "Outline", isOutlineOpen, outline)}
            </div>
            <!-- takes the room of a closed outline. -->
            <div
                bind:offsetHeight={shownHeight}
                class={[
                    "relative grid min-h-0 content-start border-t",
                    // at once during a drag, or the line falls behind the pointer
                    draggedHeight === null && ["transition-[flex-grow,height,max-height,grid-template-rows]", MOTION],
                    isTemplateListOpen ? "grid-rows-[auto_1fr]" : "grid-rows-[auto_0fr]",
                    isTemplateListOpen && !isOutlineOpen ? "grow" : "grow-0",
                ]}
                style:height={findTemplatesHeight()}
                style:max-height={findTemplatesMaxHeight()}
            >
                {#if isOutlineOpen && isTemplateListOpen}
                    <!-- over the line between the two -->
                    <ResizeHandle
                        label="Height of the templates"
                        edge="top"
                        class="-top-1.25"
                        size={shownHeight}
                        minSize={MIN_PART_PIXELS}
                        maxSize={Math.max(MIN_PART_PIXELS, panelHeight - MIN_PART_PIXELS)}
                        onDrag={(newHeight) => (draggedHeight = newHeight)}
                        onResize={resizeTemplates}
                    />
                {/if}
                {@render partContent("templates", "Templates", isTemplateListOpen, templateList)}
            </div>
        </div>
    </div>
    <ResizeHandle
        label="Width of the outline and templates"
        edge="right"
        size={shownWidth}
        minSize={MIN_WIDTH_PIXELS}
        maxSize={MAX_WIDTH_PIXELS}
        onDrag={(newWidth) => (draggedWidth = newWidth)}
        onResize={resize}
    />
</aside>
