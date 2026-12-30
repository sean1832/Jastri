<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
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
        /** Look for values that could follow the template on screen. */
        onFindMatches: () => void;
        /** Receives an object or list of the outline, to show in the form. */
        onGoTo: (place: ValuePlace) => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
        /** Receives the closed parts after the user opened or closed one. */
        onChangeParts: (closedParts: readonly NavigationPart[]) => void;
    }

    const MIN_WIDTH_PIXELS = 160;
    const MAX_WIDTH_PIXELS = 480;

    let { file, width, closedParts = [], onFindMatches, onGoTo, onResize, onChangeParts }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window

    const hasDraft = $derived(file.draft !== null);
    const isOutlineOpen = $derived(!closedParts.includes("outline"));
    const isTemplateListOpen = $derived(!closedParts.includes("templates"));

    function togglePart(part: NavigationPart): void {
        if (closedParts.includes(part)) {
            onChangeParts(closedParts.filter((closedPart) => closedPart !== part));
            return;
        }
        onChangeParts([...closedParts, part]);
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
</script>

{#snippet partContent(part: NavigationPart, label: string, isOpen: boolean, content: Snippet)}
    <h2 class="shrink-0">
        <button
            type="button"
            class="text-muted-foreground hover:text-foreground focus:bg-muted flex h-8 w-full cursor-pointer items-center px-2 text-xs"
            aria-expanded={isOpen}
            aria-controls={`navigation-${part}`}
            onclick={() => togglePart(part)}
        >
            <span class="grid w-5 shrink-0 place-items-center">
                <ChevronRightIcon class="size-4 data-[open=true]:rotate-90" data-open={isOpen} />
            </span>
            <span class="truncate">{label}</span>
        </button>
    </h2>
    <!-- hidden, not removed, so that it keeps its opened lines -->
    <div id={`navigation-${part}`} class="min-h-0 overflow-auto pb-2" hidden={!isOpen}>
        {@render content()}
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
    class="bg-sidebar text-sidebar-foreground border-sidebar-border relative min-w-40 border-r"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <div class={["flex h-full flex-col transition-opacity", hasDraft && "opacity-50 delay-800"]} inert={hasDraft}>
        <div class={["flex flex-col", isOutlineOpen ? "min-h-0 flex-1" : "shrink-0"]}>
            {@render partContent("outline", "Outline", isOutlineOpen, outline)}
        </div>
        <!-- takes the room of a closed outline -->
        <div
            class={[
                "border-sidebar-border flex flex-col border-t",
                isTemplateListOpen && !isOutlineOpen ? "min-h-0 flex-1" : "max-h-2/5 shrink-0",
            ]}
        >
            {@render partContent("templates", "Templates", isTemplateListOpen, templateList)}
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
