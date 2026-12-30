<script lang="ts">
    import BracesIcon from "@lucide/svelte/icons/braces";
    import Columns2Icon from "@lucide/svelte/icons/columns-2";
    import FormIcon from "@lucide/svelte/icons/form";
    import CollapseAllIcon from "@lucide/svelte/icons/list-chevrons-down-up";
    import IndentationIcon from "@lucide/svelte/icons/list-indent-increase";
    import ExpandAllIcon from "@lucide/svelte/icons/list-chevrons-up-down";
    import LockIcon from "@lucide/svelte/icons/lock";
    import LockOpenIcon from "@lucide/svelte/icons/lock-open";
    import type { Component } from "svelte";
    import Menu from "../controls/Menu.svelte";
    import { buildIndentationMenu } from "./indentation-menu";
    import type { FileView, OpenFile } from "./open-file.svelte";
    import { findFolderHint } from "./path-parts";
    import Tab from "./Tab.svelte";

    interface Props {
        /** Open files, left to right. */
        files: readonly OpenFile[];
        /** File on screen. Null while the start screen shows. */
        shownFile: OpenFile | null;
        onShow: (file: OpenFile) => void;
        /** Close a tab. Not yet confirmed when the file is unsaved. */
        onClose: (file: OpenFile) => void;
        onToggleLock: (file: OpenFile) => void;
        /** Collapse every group and list on screen. */
        onCollapseAll: () => void;
        /** Open every group and list on screen. */
        onExpandAll: () => void;
        /** Change the indentation of a file. Receives the spaces of one level, empty for none. */
        onIndent: (file: OpenFile, indentation: string) => void;
        /** Put a file on one line. Not yet confirmed when it has comments. */
        onMinify: (file: OpenFile) => void;
    }

    /** Button for the file on screen. */
    interface BarButton {
        readonly label: string;
        /** Whether it looks pressed. */
        readonly isOn: boolean;
        readonly Icon: Component;
        /** State for screen readers. Undefined when the label tells it. */
        readonly isPressed?: boolean;
        readonly isDisabled?: boolean;
        /** Whether its menu is open. Undefined for a button without a menu. */
        readonly isExpanded?: boolean;
        readonly onclick: (event: MouseEvent & { currentTarget: HTMLElement }) => void;
    }

    interface ViewButton {
        readonly view: FileView;
        readonly label: string;
        readonly Icon: Component;
    }

    const VIEW_BUTTONS: readonly ViewButton[] = [
        { view: "form", label: "Form", Icon: FormIcon },
        { view: "both", label: "Form and JSON", Icon: Columns2Icon },
        { view: "json", label: "JSON", Icon: BracesIcon },
    ];

    let { files, shownFile, onShow, onClose, onToggleLock, onCollapseAll, onExpandAll, onIndent, onMinify }: Props =
        $props();

    let menuAnchor = $state.raw<HTMLElement | null>(null);
    let focusedBefore: HTMLElement | null = null; // when the menu opened

    const menuGroups = $derived.by(() => {
        if (menuAnchor === null || shownFile === null) {
            return []; // looking for comments takes a while in a large file
        }
        const file = shownFile;
        return buildIndentationMenu({
            file: file.document,
            onIndent: (indentation) => {
                focusedBefore?.focus({ preventScroll: true });
                onIndent(file, indentation);
            },
            onMinify: () => {
                focusedBefore?.focus({ preventScroll: true });
                onMinify(file);
            },
        });
    });
    const lockLabel = $derived(shownFile?.isLocked ? "Unlock structure" : "Lock structure");

    function findHint(file: OpenFile): string {
        if (file.place === null) {
            return "";
        }
        const otherFiles = files.filter((otherFile) => otherFile !== file);
        const otherPaths = otherFiles.flatMap(({ place }) => place?.path ?? []);
        return findFolderHint(file.place.path, otherPaths);
    }

    function toggleMenu(file: OpenFile, button: HTMLElement): void {
        if (menuAnchor !== null) {
            menuAnchor = null;
            return;
        }
        file.takeTyping(); // the menu tells about the text as it is now
        focusedBefore = findFocused();
        menuAnchor = button;
    }

    // the text editor is in a shadow root, which hides its focus from the page
    function findFocused(): HTMLElement | null {
        const focused = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
        return focused instanceof HTMLElement ? focused : null;
    }

    function scrollSideways(event: WheelEvent & { currentTarget: HTMLElement }): void {
        if (event.deltaX === 0) {
            event.currentTarget.scrollLeft += event.deltaY; // a mouse wheel only turns up and down
        }
    }
</script>

{#snippet button({ label, isOn, Icon, isPressed, isDisabled, isExpanded, onclick }: BarButton)}
    <button
        type="button"
        class={[
            "disabled:pointer-events-none disabled:opacity-40",
            "hover:bg-accent grid size-7 cursor-pointer place-items-center rounded-sm [&_svg]:size-4",
            isOn ? "bg-accent text-accent-foreground" : "text-muted-foreground",
        ]}
        data-tooltip={label}
        aria-label={label}
        aria-pressed={isPressed}
        aria-haspopup={isExpanded === undefined ? undefined : "menu"}
        aria-expanded={isExpanded}
        disabled={isDisabled}
        onmousedown={(event) => event.preventDefault()}
        {onclick}
    >
        <Icon />
    </button>
{/snippet}

{#snippet separator()}
    <div class="bg-border h-4 w-px"></div>
{/snippet}

<div class="bg-sidebar border-sidebar-border flex h-10 shrink-0 border-b">
    <!-- lies over the bar line, which the tab on screen then covers -->
    <nav
        class="-mb-px flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
        aria-label="Open files"
        onwheel={scrollSideways}
    >
        {#each files as file (file)}
            <Tab
                {file}
                folderHint={findHint(file)}
                isShown={file === shownFile}
                onShow={() => onShow(file)}
                onClose={() => onClose(file)}
            />
        {/each}
    </nav>
    <!-- buttons for the file on screen, as the editor actions of VS Code. A press leaves the focus in the form -->
    {#if shownFile !== null}
        <div class="flex shrink-0 items-center gap-1.5 px-1.5">
            <div role="group" aria-label="Layout" class="flex gap-0.5">
                <!-- first, so the others stay in place when it goes away -->
                {#if shownFile.view !== "form"}
                    {@render button({
                        label: "JSON indentation",
                        isOn: menuAnchor !== null,
                        Icon: IndentationIcon,
                        isExpanded: menuAnchor !== null,
                        isDisabled: shownFile.draft !== null, // an edit would replace the draft
                        onclick: ({ currentTarget }) => toggleMenu(shownFile, currentTarget),
                    })}
                {/if}
                {@render button({
                    label: "Collapse all",
                    isOn: false,
                    Icon: CollapseAllIcon,
                    onclick: onCollapseAll,
                })}
                {@render button({
                    label: "Expand all",
                    isOn: false,
                    Icon: ExpandAllIcon,
                    onclick: onExpandAll,
                })}
            </div>
            {@render separator()}
            <div role="group" aria-label="View" class="flex gap-0.5">
                {#each VIEW_BUTTONS as { view, label, Icon } (view)}
                    {@render button({
                        label,
                        isOn: shownFile.view === view,
                        Icon,
                        isPressed: shownFile.view === view,
                        onclick: () => (shownFile.view = view),
                    })}
                {/each}
            </div>
            {@render separator()}
            {@render button({
                label: lockLabel,
                isOn: shownFile.isLocked,
                Icon: shownFile.isLocked ? LockIcon : LockOpenIcon,
                isDisabled: shownFile.draft !== null, // an edit would replace the draft
                onclick: () => onToggleLock(shownFile),
            })}
        </div>
        <Menu anchor={menuAnchor} groups={menuGroups} onClose={() => (menuAnchor = null)} />
    {/if}
</div>
