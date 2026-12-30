<script lang="ts">
    import CopyIcon from "@lucide/svelte/icons/copy";
    import MapPinIcon from "@lucide/svelte/icons/map-pin";
    import { tick } from "svelte";
    import { toast } from "svelte-sonner";
    import { buildMenuPoint } from "../controls/menu-point";
    import type { MenuPoint } from "../controls/menu-point";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/MenuEntries.svelte";
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import type { FoundProblem, ProblemList } from "../document/problems";
    import { buildProblemPath } from "./problem-path";

    interface Props {
        problemList: ProblemList;
        /** Height in pixels. */
        height: number;
        /** Receives the problem to go to. */
        onChoose: (problem: FoundProblem) => void;
        /** Give the focus back to the form. */
        onLeave: () => void;
        /** Receives the new height in pixels. */
        onResize: (height: number) => void;
    }

    /** One problem in the list. */
    interface Line {
        readonly problem: FoundProblem;
        /** Empty for a problem at the top of the file. */
        readonly path: string;
    }

    /** Menu of a right-clicked line. */
    interface LineMenu {
        readonly point: MenuPoint;
        readonly index: number;
        readonly line: Line;
    }

    const LINES_STEP = 200; // more at once makes the panel slow
    const MIN_HEIGHT_PIXELS = 90; // heading and two lines
    const FORM_MIN_HEIGHT_PIXELS = 126; // with the gap between the two

    let { problemList, height, onChoose, onLeave, onResize }: Props = $props();

    let area: HTMLElement;
    let draggedHeight = $state<number | null>(null);
    let shownHeight = $state(0); // less than asked for in a low window
    let fullHeight = $state(0); // of the form and the panel

    let lineCount = $state(LINES_STEP);
    let lastIndex = $state(0); // line that had the focus last
    let list = $state<HTMLElement>();
    let menu = $state.raw<LineMenu | null>(null);

    const problems = $derived(problemList.problems);
    const lines: readonly Line[] = $derived(
        problems.slice(0, lineCount).map((problem) => {
            return { problem, path: buildProblemPath(problemList.content.root, problem) };
        }),
    );
    const numberWidth = $derived(`${String(lines.length).length}ch`);
    const tabIndex = $derived(Math.min(lastIndex, lines.length - 1)); // the one line that Tab reaches

    const menuItems = $derived(menu === null ? [] : buildMenuItems(menu));

    $effect(() => {
        const parent = area.parentElement;
        if (parent === null) {
            return;
        }
        const observer = new ResizeObserver(() => {
            fullHeight = parent.clientHeight;
        });
        observer.observe(parent);
        return () => observer.disconnect();
    });

    function resize(newHeight: number): void {
        draggedHeight = null;
        onResize(newHeight);
    }

    function buildMenuItems({ index, line: { problem, path } }: LineMenu): MenuItem[] {
        const items = [
            {
                label: "Copy message",
                icon: CopyIcon,
                hint: `${SHORTCUT_KEY}+C`,
                onSelect: () => void copy(problem.message, index),
            },
        ];
        if (path === "") {
            return items;
        }
        const text = `${path}: ${problem.message}`;
        return [...items, { label: "Copy with location", icon: MapPinIcon, onSelect: () => void copy(text, index) }];
    }

    async function copy(text: string, index: number): Promise<void> {
        focusLine(index); // the menu had the focus
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            toast("Could not copy to the clipboard.");
        }
    }

    async function openMenu(event: MouseEvent, index: number): Promise<void> {
        event.preventDefault(); // the web view has its own
        menu = null; // one that is open on another line would give the focus back to that line
        await tick();
        focusLine(index);
        menu = { point: buildMenuPoint(event), index, line: lines[index] };
    }

    function runCopy(event: ClipboardEvent): void {
        const isLine = event.target instanceof Element && event.target.closest("[data-line]") !== null;
        if (!isLine) {
            return;
        }
        event.preventDefault();
        event.clipboardData?.setData("text/plain", lines[tabIndex].problem.message);
    }

    function runKey(event: KeyboardEvent): void {
        switch (event.key) {
            case "ArrowDown":
                focusLine(tabIndex + 1);
                break;
            case "ArrowUp":
                focusLine(tabIndex - 1);
                break;
            case "Escape":
                onLeave();
                break;
            default:
                return;
        }
        event.preventDefault(); // the arrows would scroll the list too
    }

    function focusLine(index: number): void {
        list?.querySelectorAll<HTMLElement>("[data-line]").item(index)?.focus();
    }
</script>

<div
    bind:this={area}
    bind:offsetHeight={shownHeight}
    class="relative shrink-0"
    style:height={`${draggedHeight ?? height}px`}
    style:max-height={`calc(100% - ${FORM_MIN_HEIGHT_PIXELS}px)`}
>
    <ResizeHandle
        label="Height of the problems"
        edge="top"
        size={shownHeight}
        minSize={MIN_HEIGHT_PIXELS}
        maxSize={fullHeight - FORM_MIN_HEIGHT_PIXELS}
        onDrag={(newHeight) => (draggedHeight = newHeight)}
        onResize={resize}
    />
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <section
        id="problems"
        aria-label="Problems"
        tabindex="-1"
        class="bg-background rounded-panel flex h-full flex-col overflow-hidden border outline-none"
        onkeydown={runKey}
        oncopy={runCopy}
    >
        <h2 class="text-muted-foreground px-4 pt-2 pb-1 text-xs">Problems</h2>
        {#if lines.length === 0}
            <p class="px-4 py-1">No problems.</p>
        {:else}
            <ul bind:this={list} class="min-h-0 flex-1 overflow-auto pb-2">
                {#each lines as { problem, path }, index (index)}
                    <li>
                        <button
                            type="button"
                            id={`problem-${index}`}
                            class="hover:bg-accent focus:bg-muted flex w-full cursor-pointer gap-3 px-4 py-1 text-left"
                            tabindex={index === tabIndex ? 0 : -1}
                            data-line
                            onfocus={() => (lastIndex = index)}
                            onclick={() => onChoose(problem)}
                            oncontextmenu={(event) => void openMenu(event, index)}
                        >
                            <span
                                class="text-muted-foreground shrink-0 text-right tabular-nums"
                                style:min-width={numberWidth}
                            >
                                {index + 1}
                            </span>
                            <span class="min-w-0 wrap-anywhere">{problem.message}</span>
                            <span class="text-muted-foreground min-w-0 wrap-anywhere">{path}</span>
                        </button>
                    </li>
                {/each}
                {#if problems.length > lines.length}
                    <li>
                        <button
                            type="button"
                            class="text-link hover:bg-accent h-8 w-full cursor-pointer px-4 text-left"
                            onclick={() => (lineCount += LINES_STEP)}
                        >
                            Show more ({problems.length - lines.length} left)
                        </button>
                    </li>
                {/if}
            </ul>
        {/if}
    </section>
</div>

<Menu anchor={menu?.point ?? null} groups={[menuItems]} onClose={() => (menu = null)} />
