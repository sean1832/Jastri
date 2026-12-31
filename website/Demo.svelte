<script lang="ts">
    import BracesIcon from "@lucide/svelte/icons/braces";
    import Columns2Icon from "@lucide/svelte/icons/columns-2";
    import FormIcon from "@lucide/svelte/icons/form";
    import PanelRightIcon from "@lucide/svelte/icons/panel-right";
    import PlayIcon from "@lucide/svelte/icons/play";
    import Redo2Icon from "@lucide/svelte/icons/redo-2";
    import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
    import SearchIcon from "@lucide/svelte/icons/search";
    import SquareIcon from "@lucide/svelte/icons/square";
    import Undo2Icon from "@lucide/svelte/icons/undo-2";
    import { BitsConfig } from "bits-ui";
    import { onMount, tick, untrack } from "svelte";
    import type { Component } from "svelte";
    import { toast } from "svelte-sonner";
    import Button from "../src/lib/controls/Button.svelte";
    import HoverTooltip from "../src/lib/controls/HoverTooltip.svelte";
    import { findCommand, getShortcutHint } from "../src/lib/controls/shortcuts";
    import Toaster from "../src/lib/controls/Toaster.svelte";
    import { readJson } from "../src/lib/document/json";
    import { readSchema } from "../src/lib/document/schema";
    import { minify } from "../src/lib/document/spacing";
    import type { SearchQuery } from "../src/lib/document/search";
    import type { JsonValue } from "../src/lib/document/value";
    import EditorScreen from "../src/lib/window/EditorScreen.svelte";
    import { OpenFile } from "../src/lib/window/open-file.svelte";
    import type { FileView } from "../src/lib/window/open-file.svelte";
    import type { Example } from "./examples";
    import { MOVE_MILLISECONDS, pause, play } from "./playback";
    import type { Hand } from "./playback";

    interface Props {
        /** What the demo starts with. */
        example: Example;
    }

    interface ViewButton {
        readonly view: FileView;
        readonly label: string;
        readonly Icon: Component;
    }

    const ICON_BUTTON_LOOK = "text-muted-foreground size-7 p-0";
    const OPENING_PAUSE_MILLISECONDS = 200; // the editor takes the focus shortly after it opens
    const FIRST_PAUSE_MILLISECONDS = 100; // to draw the form and the hand before it moves
    const LAST_PAUSE_MILLISECONDS = 3000; // to read the result before it plays again
    const START_HAND: Hand = { leftPixels: 300, topPixels: 330, isPressed: false };
    const PRESSED_LOOK = "bg-accent text-accent-foreground";
    const EMPTY_QUERY: SearchQuery = { text: "", isCaseSensitive: false, isWholeWord: false, scope: "all" };
    // not the tab bar of the app, which scrolls the page around the demo to its tab
    const VIEW_BUTTONS: readonly ViewButton[] = [
        { view: "form", label: "Form", Icon: FormIcon },
        { view: "both", label: "Form and JSON", Icon: Columns2Icon },
        { view: "json", label: "JSON", Icon: BracesIcon },
    ];

    let { example }: Props = $props();

    let file = $state.raw(untrack(() => buildFile(example)));
    let isPanelOpen = $state(untrack(() => example.isSettingsOpen));
    let panelWidth = $state(260);
    let problemsHeight = $state(untrack(() => example.problemsHeight));
    let jsonWidthFraction = $state(0.4); // the search bar fits beside it
    let isSearchOpen = $state(untrack(() => example.isSearchOpen));
    let searchQuery = $state.raw(EMPTY_QUERY);
    let isReplaceOpen = $state(false);
    let replaceText = $state("");

    let stage: HTMLElement;
    let hand = $state.raw<Hand | null>(null); // null while nothing plays
    let isOpening = $state(true);
    let isLit = $state(false); // page.ts lights one section at a time
    let isOnScreen = $state(false);
    let isTaken = $state(matchMedia("(prefers-reduced-motion: reduce)").matches); // by the visitor, until Play

    const isPlaying = $derived(example.steps.length > 0 && isLit && isOnScreen && !isTaken);

    onMount(() => {
        const timer = setTimeout(() => (isOpening = false), OPENING_PAUSE_MILLISECONDS);
        const screenObserver = new IntersectionObserver(([entry]) => (isOnScreen = entry.isIntersecting));
        screenObserver.observe(stage);
        const frame = window.frameElement; // null when the demo is opened by itself
        const readFrame = (): void => {
            isLit = frame === null || !frame.hasAttribute("inert");
        };
        const frameObserver = new MutationObserver(readFrame);
        if (frame !== null) {
            frameObserver.observe(frame, { attributeFilter: ["inert"] });
        }
        readFrame();
        return () => {
            clearTimeout(timer);
            screenObserver.disconnect();
            frameObserver.disconnect();
        };
    });

    $effect(() => {
        if (!isPlaying) {
            return;
        }
        const controller = new AbortController();
        void playAgainAndAgain(controller.signal);
        return () => {
            controller.abort();
            hand = null;
        };
    });

    // the page around the demo draws the glow, see style.css. No frame when the demo is opened by itself
    $effect(() => {
        window.frameElement?.classList.toggle("is-playing", isPlaying);
    });

    async function playAgainAndAgain(signal: AbortSignal): Promise<void> {
        try {
            while (!signal.aborted) {
                startAgain();
                hand = START_HAND;
                await pause(FIRST_PAUSE_MILLISECONDS, signal);
                await play(example.steps, (newHand) => (hand = newHand), signal);
                await pause(LAST_PAUSE_MILLISECONDS, signal);
            }
        } catch (error) {
            if (!signal.aborted) {
                isTaken = true;
                throw error;
            }
        }
    }

    function togglePlaying(): void {
        isTaken = isPlaying;
    }

    // the click that stops the demo does nothing else, or it would close an open window or menu. A pointer that only
    // moves would take the drag handle away from the hand
    function takeOver(event: Event): void {
        if (!isPlaying || !event.isTrusted || isOnBar(event)) {
            return;
        }
        event.stopPropagation();
        if (event.type === "click") {
            isTaken = true;
        }
    }

    function isOnBar({ target }: Event): boolean {
        return target instanceof Element && target.closest("#bar") !== null;
    }

    function undo(): void {
        isTaken = true;
        file.undo();
    }

    function redo(): void {
        isTaken = true;
        file.redo();
    }

    // no place on disk, so nothing is read or saved
    function buildFile({ fileName, text, sidecarText, isLocked, view, selectedPath }: Example): OpenFile {
        const newFile = new OpenFile(
            readJson(text),
            null,
            {
                kind: "read",
                schema: { ...readSchema(sidecarText), isLocked },
                encoding: "utf8",
                stamp: { modifiedMicroseconds: 0, sizeBytes: 0 },
            },
            fileName,
        );
        newFile.view = view;
        let value: JsonValue | undefined = newFile.document.root;
        for (const step of selectedPath) {
            if (value !== undefined) {
                newFile.openIds.add(value.id);
            }
            value = findChild(value, step);
            newFile.selectedId = value?.id ?? null;
        }
        return newFile;
    }

    function findChild(value: JsonValue | undefined, step: string | number): JsonValue | undefined {
        switch (value?.kind) {
            case "object":
                return value.fields.find(({ key }) => key === step)?.value;
            case "list":
                return value.items[Number(step)]?.value;
            default:
                return undefined;
        }
    }

    function startAgain(): void {
        toast.dismiss();
        file = buildFile(example);
        isPanelOpen = example.isSettingsOpen;
        problemsHeight = example.problemsHeight;
        isSearchOpen = example.isSearchOpen;
        searchQuery = EMPTY_QUERY;
        isReplaceOpen = false;
        replaceText = "";
    }

    async function toggleSearch(): Promise<void> {
        isTaken = true;
        isSearchOpen = !isSearchOpen;
        await tick();
        document.getElementById("search-text")?.focus();
    }

    function takeFromStart(): void {
        isTaken = true;
        startAgain();
    }

    function runShortcut(event: KeyboardEvent): void {
        const command = findCommand("file", event);
        if (command !== "undo" && command !== "redo") {
            return; // the others are for files on disk
        }
        event.preventDefault();
        if (document.querySelector("[role=alertdialog], [data-blocks-shortcuts]") !== null) {
            return;
        }
        if (command === "undo") {
            undo();
        } else {
            redo();
        }
    }

    function ignore(): void {
        // for the part of the app that the demo leaves out: the disk
    }
</script>

<svelte:window
    onkeydown={runShortcut}
    onpointermovecapture={takeOver}
    onpointeroutcapture={takeOver}
    onpointerdowncapture={takeOver}
    onclickcapture={takeOver}
/>

<div class="bg-frame flex h-screen flex-col">
    <!-- stays in use while a window is open or the demo plays -->
    <div id="bar" class="px-frame h-title-bar pointer-events-auto flex shrink-0 items-center gap-0.5">
        <Button
            variant="ghost"
            class={ICON_BUTTON_LOOK}
            data-tooltip="Undo"
            data-tooltip-keys={getShortcutHint("undo")}
            aria-label="Undo"
            disabled={!file.canUndo}
            onclick={undo}
        >
            <Undo2Icon />
        </Button>
        <Button
            variant="ghost"
            class={ICON_BUTTON_LOOK}
            data-tooltip="Redo"
            data-tooltip-keys={getShortcutHint("redo")}
            aria-label="Redo"
            disabled={!file.canRedo}
            onclick={redo}
        >
            <Redo2Icon />
        </Button>
        <Button variant="ghost" class="text-muted-foreground h-7" onclick={takeFromStart}>
            <RotateCcwIcon />
            Start again
        </Button>
        <span class="flex-1 truncate text-center">{example.fileName}</span>
        {#if example.isSearchOpen}
            <!-- way back for a visitor who closes the search bar -->
            <Button
                variant="ghost"
                class={[ICON_BUTTON_LOOK, isSearchOpen && PRESSED_LOOK].join(" ")}
                data-tooltip="Search and replace"
                aria-label="Search and replace"
                aria-pressed={isSearchOpen}
                onclick={() => void toggleSearch()}
            >
                <SearchIcon />
            </Button>
        {/if}
        {#if example.steps.length > 0}
            <Button variant="ghost" class="text-muted-foreground h-7" onclick={togglePlaying}>
                {#if isPlaying}
                    <SquareIcon />
                    Stop
                {:else}
                    <PlayIcon />
                    Play
                {/if}
            </Button>
        {/if}
        {#if example.hasViewButtons}
            <div role="group" aria-label="View" class="flex gap-0.5">
                {#each VIEW_BUTTONS as { view, label, Icon } (view)}
                    <Button
                        variant="ghost"
                        class={[ICON_BUTTON_LOOK, file.view === view && PRESSED_LOOK].join(" ")}
                        data-tooltip={label}
                        aria-label={label}
                        aria-pressed={file.view === view}
                        onclick={() => (file.view = view)}
                    >
                        <Icon />
                    </Button>
                {/each}
            </div>
            <Button
                variant="ghost"
                class={[ICON_BUTTON_LOOK, isPanelOpen && PRESSED_LOOK].join(" ")}
                data-tooltip="Settings of the selected field"
                aria-label="Settings of the selected field"
                aria-pressed={isPanelOpen}
                onclick={() => (isPanelOpen = !isPanelOpen)}
            >
                <PanelRightIcon />
            </Button>
        {/if}
    </div>
    <div
        class={["group/stage relative flex min-h-0 flex-1 flex-col", isPlaying && "pointer-events-auto cursor-pointer"]}
    >
        <!-- takes no focus while it opens or plays, or the page around the demo would lose it -->
        <div bind:this={stage} id="stage" class="flex min-h-0 flex-1 flex-col" inert={isPlaying || isOpening}>
            <BitsConfig defaultPortalTo="#stage">
                <!-- grid that EditorScreen expects, as in App.svelte -->
                <div
                    class={[
                        "gap-x-frame px-frame pb-frame grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)]",
                        isPanelOpen
                            ? "grid-cols-[minmax(--spacing(105),1fr)_auto]"
                            : "grid-cols-[minmax(--spacing(105),1fr)]",
                    ]}
                >
                    <!-- top of the box of the file, in the place of the tab bar -->
                    <div class="bg-background rounded-t-panel h-2 border border-b-0"></div>
                    {#key file}
                        <EditorScreen
                            {file}
                            errorMessage=""
                            onReload={ignore}
                            onReloadSidecar={ignore}
                            onMinify={() => file.edit(minify(file.document))}
                            {problemsHeight}
                            onResizeProblems={(height) => (problemsHeight = height)}
                            searchQuery={isSearchOpen ? searchQuery : null}
                            searchSide="form"
                            onSearch={(query) => (searchQuery = query)}
                            onCloseSearch={() => (isSearchOpen = false)}
                            replaceText={isReplaceOpen ? replaceText : null}
                            onToggleReplace={() => (isReplaceOpen = !isReplaceOpen)}
                            onReplaceTextChange={(text) => (replaceText = text)}
                            panelWidth={isPanelOpen ? panelWidth : null}
                            onOpenPanel={() => (isPanelOpen = true)}
                            onResizePanel={(width) => (panelWidth = width)}
                            {jsonWidthFraction}
                            onResizeJson={(widthFraction) => (jsonWidthFraction = widthFraction)}
                        />
                    {/key}
                </div>
                <Toaster />
                <HoverTooltip />
            </BitsConfig>
        </div>
        {#if isPlaying}
            <!-- shows on hover that a click takes over, see takeOver -->
            <div
                class="ring-logo mx-frame mb-frame pointer-events-none absolute inset-1 z-90 flex items-end justify-center rounded-md pb-5 opacity-0 ring-2 transition-opacity duration-150 ring-inset group-hover/stage:opacity-100"
            >
                <span class="bg-foreground text-background rounded-full px-4 py-2 font-medium shadow-lg">
                    Click to try it
                </span>
            </div>
        {/if}
    </div>
    {#if hand !== null}
        <svg
            id="hand"
            class="pointer-events-none fixed top-0 left-0 z-100 size-6 overflow-visible ease-in-out"
            style:transform={`translate(${hand.leftPixels}px, ${hand.topPixels}px)`}
            style:transition-property="transform"
            style:transition-duration={`${hand.isPressed ? 0 : MOVE_MILLISECONDS}ms`}
            viewBox="0 0 24 24"
            aria-hidden="true"
        >
            <circle r="16" class={["fill-logo/40 transition-opacity duration-150", !hand.isPressed && "opacity-0"]} />
            <path
                d="M0 0 V19 L5 14.5 L8.2 22 L11.6 20.5 L8.4 13.3 H15 Z"
                class="fill-black stroke-white"
                stroke-width="1.5"
                stroke-linejoin="round"
            />
        </svg>
    {/if}
</div>
