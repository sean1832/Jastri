<script lang="ts">
    import CopyIcon from "@lucide/svelte/icons/copy";
    import MinusIcon from "@lucide/svelte/icons/minus";
    import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
    import PanelRightIcon from "@lucide/svelte/icons/panel-right";
    import SquareIcon from "@lucide/svelte/icons/square";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
    import XIcon from "@lucide/svelte/icons/x";
    import { onMount } from "svelte";
    import MenuBar from "../controls/MenuBar.svelte";
    import type { RecentFile } from "../disk/recent-files";
    import { openNewIssue, openProjectPage } from "../disk/web-page";
    import { closeWindow, followMaximized, minimizeWindow, toggleMaximizedWindow } from "../disk/window-buttons";
    import type { ThemeChoice } from "../disk/window-theme";
    import { IS_MAC } from "../controls/shortcut-key";
    import { getShortcutHint } from "../controls/shortcuts";
    import type { FileCommand } from "../controls/shortcuts";
    import Logo from "../icons/logo.svelte";
    import { buildIssueText, readAboutRows } from "./about";
    import AboutDialog from "./AboutDialog.svelte";
    import type { FileView, OpenFile } from "./open-file.svelte";
    import ShortcutDialog from "./ShortcutDialog.svelte";
    import { buildTitleBarMenus } from "./title-bar-menus";

    interface Props {
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        /** Newest first. */
        recentFiles: readonly RecentFile[];
        /** Theme that the user picked. */
        theme: ThemeChoice;
        isSidePanelOpen: boolean;
        isNavigationPanelOpen: boolean;
        isProblemsPanelOpen: boolean;
        /** Show the start screen. */
        onShowStart: () => void;
        /** Run a command picked in a menu. */
        onRun: (command: FileCommand) => void;
        /** Receives the path of a recent file. */
        onOpen: (path: string) => void;
        onChangeTheme: (theme: ThemeChoice) => void;
    }

    const WINDOW_BUTTON_LOOK = "grid w-11.5 place-items-center hover:bg-accent [&_svg]:size-3.5 [&_svg]:stroke-[1.5]";

    const PANEL_BUTTON_LOOK =
        "hover:bg-accent my-0.5 grid w-7 cursor-pointer place-items-center rounded-sm text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground [&_svg]:size-4";

    let {
        shownFile,
        recentFiles,
        theme,
        isSidePanelOpen,
        isNavigationPanelOpen,
        isProblemsPanelOpen,
        onShowStart,
        onRun,
        onOpen,
        onChangeTheme,
    }: Props = $props();

    let isMaximized = $state(false);
    let isAboutOpen = $state(false);
    let isShortcutListOpen = $state(false);

    const problemCount = $derived(shownFile?.problemList.problems.length ?? 0);
    const maximizeLabel = $derived(isMaximized ? "Restore" : "Maximise");

    const menus = $derived(
        buildTitleBarMenus({
            file: shownFile,
            recentFiles,
            theme,
            isNavigationPanelOpen,
            isSidePanelOpen,
            isProblemsPanelOpen,
            onRun,
            onOpen,
            onChangeView: changeView,
            onChangeTheme,
            onExit: closeWindow,
            onShowShortcuts: () => (isShortcutListOpen = true),
            onReportIssue: reportIssue,
            onShowProjectPage: openProjectPage,
            onShowAbout: () => (isAboutOpen = true),
        }),
    );

    onMount(() => {
        const stopFollowing = followMaximized((isNowMaximized) => {
            isMaximized = isNowMaximized;
        });
        return () => {
            void stopFollowing();
        };
    });

    function changeView(view: FileView): void {
        if (shownFile !== null) {
            shownFile.view = view;
        }
    }

    async function reportIssue(): Promise<void> {
        await openNewIssue(buildIssueText(await readAboutRows()));
    }

    function keepFocus(event: MouseEvent): void {
        event.preventDefault(); // system buttons leave the focus in the box too
    }
</script>

<!-- macOS draws its own buttons over the left end -->
<header class="bg-title-bar h-title-bar flex shrink-0 select-none data-[mac=true]:pl-19" data-mac={IS_MAC}>
    <button
        type="button"
        class="hover:bg-accent grid w-9 cursor-pointer place-items-center"
        data-tooltip="Start screen"
        aria-label="Start screen"
        aria-current={shownFile === null ? "page" : undefined}
        onclick={onShowStart}
    >
        <Logo class="size-4" />
    </button>

    <MenuBar {menus} />

    <!-- an open dialog blocks the page, moving and closing the window still work -->
    <div class="pointer-events-auto flex-1" data-tauri-drag-region></div>

    {#if shownFile !== null}
        <!-- stays while the panel is open, to close it -->
        {#if problemCount > 0 || isProblemsPanelOpen}
            <button
                type="button"
                class={[
                    "hover:bg-accent my-0.5 flex cursor-pointer items-center gap-1 rounded-sm px-1.5 text-xs [&_svg]:size-4",
                    isProblemsPanelOpen ? "bg-accent text-accent-foreground" : "text-muted-foreground",
                ]}
                data-tooltip="Problems"
                data-tooltip-keys={getShortcutHint("toggleProblemsPanel")}
                aria-label={`Problems, ${problemCount}`}
                aria-pressed={isProblemsPanelOpen}
                onmousedown={keepFocus}
                onclick={() => onRun("toggleProblemsPanel")}
            >
                <TriangleAlertIcon class={problemCount > 0 ? "text-warning" : ""} />
                {problemCount}
            </button>
        {/if}
        <button
            type="button"
            class={[PANEL_BUTTON_LOOK, "ml-1"]}
            data-tooltip="Outline and templates"
            data-tooltip-keys={getShortcutHint("toggleNavigationPanel")}
            aria-label="Outline and templates"
            aria-pressed={isNavigationPanelOpen}
            onmousedown={keepFocus}
            onclick={() => onRun("toggleNavigationPanel")}
        >
            <PanelLeftIcon />
        </button>
        <button
            type="button"
            class={[PANEL_BUTTON_LOOK, "mx-1"]}
            data-tooltip="Side panel"
            data-tooltip-keys={getShortcutHint("toggleSidePanel")}
            aria-label="Side panel"
            aria-pressed={isSidePanelOpen}
            onmousedown={keepFocus}
            onclick={() => onRun("toggleSidePanel")}
        >
            <PanelRightIcon />
        </button>
    {/if}

    {#if !IS_MAC}
        <div class="pointer-events-auto flex" role="group" aria-label="Window">
            <button
                type="button"
                class={WINDOW_BUTTON_LOOK}
                tabindex="-1"
                onmousedown={keepFocus}
                data-tooltip="Minimise"
                aria-label="Minimise"
                onclick={minimizeWindow}
            >
                <MinusIcon />
            </button>
            <button
                type="button"
                class={WINDOW_BUTTON_LOOK}
                tabindex="-1"
                onmousedown={keepFocus}
                data-tooltip={maximizeLabel}
                aria-label={maximizeLabel}
                onclick={toggleMaximizedWindow}
            >
                {#if isMaximized}
                    <CopyIcon class="-scale-x-100" />
                {:else}
                    <SquareIcon />
                {/if}
            </button>
            <button
                type="button"
                class={[WINDOW_BUTTON_LOOK, "hover:bg-window-close hover:text-white"]}
                tabindex="-1"
                onmousedown={keepFocus}
                data-tooltip="Close"
                aria-label="Close window"
                onclick={closeWindow}
            >
                <XIcon class="size-4!" />
            </button>
        </div>
    {/if}
</header>

{#if isShortcutListOpen}
    <ShortcutDialog onClose={() => (isShortcutListOpen = false)} />
{/if}
{#if isAboutOpen}
    <AboutDialog onClose={() => (isAboutOpen = false)} />
{/if}
