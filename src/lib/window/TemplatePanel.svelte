<script lang="ts">
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
    import PencilIcon from "@lucide/svelte/icons/pencil";
    import PlusIcon from "@lucide/svelte/icons/plus";
    import SearchIcon from "@lucide/svelte/icons/search";
    import Trash2Icon from "@lucide/svelte/icons/trash-2";
    import { tick } from "svelte";
    import { buildMenuPoint } from "../controls/menu-point";
    import type { MenuPoint } from "../controls/menu-point";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups } from "../controls/MenuEntries.svelte";
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import { addTemplate, deleteTemplate } from "../document/template-edits";
    import { focusFirst } from "../form/focus";
    import TemplateNameBox from "../form/TemplateNameBox.svelte";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        /** File on screen. */
        file: OpenFile;
        /** Width in pixels. */
        width: number;
        /** Look for values that could follow the template on screen. */
        onFindMatches: () => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
    }

    /** Menu of a right-clicked template. */
    interface TemplateMenu {
        readonly point: MenuPoint;
        readonly index: number;
    }

    const MIN_WIDTH_PIXELS = 160;
    const MAX_WIDTH_PIXELS = 480;

    let { file, width, onFindMatches, onResize }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window
    let lastIndex = $state(0); // line that had the focus last
    let menu = $state.raw<TemplateMenu | null>(null);
    let isNaming = $state(false); // the box for the name takes the place of the button

    const templates = $derived(file.document.schema.templates);
    const hasDraft = $derived(file.draft !== null);
    const tabIndex = $derived(Math.min(lastIndex, templates.length - 1)); // the one line that Tab reaches
    const menuGroups = $derived(menu === null ? [] : buildMenuGroups(menu.index));

    function buildMenuGroups(index: number): MenuGroups {
        return [
            [
                { label: "Rename", icon: PencilIcon, hint: "F2", onSelect: () => rename(index) },
                { label: "Find matches", icon: SearchIcon, onSelect: () => findMatches(index) },
            ],
            [{ label: "Delete", icon: Trash2Icon, hint: "Del", isDestructive: true, onSelect: () => remove(index) }],
        ];
    }

    function open(index: number): void {
        file.showTemplate(templates[index].key);
        file.showForm();
    }

    // the page of the template has the box for its name
    function rename(index: number): void {
        open(index);
        void focusFirst("template-title");
    }

    function findMatches(index: number): void {
        open(index);
        onFindMatches();
    }

    function remove(index: number): void {
        const { key } = templates[index];
        file.takeTyping();
        file.edit(deleteTemplate(file.document, key));
        void focusFirst(`template-line-${Math.min(index, templates.length - 1)}`, "new-template");
    }

    function startNaming(): void {
        isNaming = true;
        void focusFirst("template-name");
    }

    // no template comes of a half-typed name, as opening its page would surprise
    function leaveNaming(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isNaming = false; // else only the window lost the focus
        }
    }

    function runNamingKey(event: KeyboardEvent): void {
        if (event.key !== "Escape" || event.isComposing) {
            return;
        }
        event.preventDefault();
        event.stopPropagation(); // the panel would give the focus to the form
        isNaming = false;
        void focusFirst("new-template");
    }

    function add(name: string): void {
        isNaming = false;
        file.takeTyping();
        file.edit(addTemplate(file.document, name));
        open(templates.length - 1);
        void focusFirst(`add-${file.pageRoot.id}`);
    }

    async function openMenu(event: MouseEvent, index: number): Promise<void> {
        event.preventDefault(); // the web view has its own
        menu = null; // one that is open on another line would give the focus back to that line
        await tick();
        focusLine(index);
        menu = { point: buildMenuPoint(event), index };
    }

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "Escape") {
            return;
        }
        event.preventDefault();
        void focusFirst(`row-${file.selectedId}`, `add-${file.pageRoot.id}`);
    }

    function runLineKey(event: KeyboardEvent, index: number): void {
        switch (event.key) {
            case "ArrowDown":
                focusLine(index + 1);
                break;
            case "ArrowUp":
                focusLine(index - 1);
                break;
            case "F2":
                rename(index);
                break;
            case "Delete":
                remove(index);
                break;
            default:
                return;
        }
        event.preventDefault(); // the arrows would scroll the list too
    }

    function focusLine(index: number): void {
        document.getElementById(`template-line-${index}`)?.focus();
    }

    function resize(newWidth: number): void {
        draggedWidth = null;
        onResize(newWidth);
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    id="templates"
    aria-label="Templates"
    class="bg-sidebar text-sidebar-foreground border-sidebar-border relative min-w-40 border-r"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <div class={["h-full overflow-auto py-2 transition-opacity", hasDraft && "opacity-50 delay-800"]} inert={hasDraft}>
        <h2 class="text-muted-foreground px-4 pb-1 text-xs">Templates</h2>
        <ul>
            {#each templates as { key, name }, index (key)}
                <li>
                    <button
                        type="button"
                        id={`template-line-${index}`}
                        class="focus:bg-muted aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground enabled:hover:bg-accent flex h-7 w-full items-center gap-2 px-4 text-left enabled:cursor-pointer"
                        tabindex={index === tabIndex ? 0 : -1}
                        disabled={file.isLocked}
                        aria-current={key === file.templateKey ? "page" : undefined}
                        onfocus={() => (lastIndex = index)}
                        onclick={() => open(index)}
                        onkeydown={(event) => runLineKey(event, index)}
                        oncontextmenu={(event) => void openMenu(event, index)}
                    >
                        <LayoutTemplateIcon class="text-muted-foreground size-4 shrink-0" />
                        <span class="truncate">{name}</span>
                    </button>
                </li>
            {/each}
        </ul>
        {#if file.isLocked}
            <p class="text-muted-foreground px-4 py-1">The structure is locked.</p>
        {:else if isNaming}
            <div
                role="presentation"
                class="flex h-7 items-center gap-1.5 pr-2 pl-4"
                onfocusout={leaveNaming}
                onkeydown={runNamingKey}
            >
                <LayoutTemplateIcon class="text-muted-foreground size-4 shrink-0" />
                <TemplateNameBox {templates} onMake={add} />
            </div>
        {:else}
            <button
                type="button"
                id="new-template"
                class="text-link hover:bg-accent focus:bg-muted flex h-7 w-full cursor-pointer items-center gap-2 px-4"
                onclick={startNaming}
            >
                <PlusIcon class="size-4 shrink-0" />
                <span class="truncate">New template</span>
            </button>
        {/if}
    </div>
    <ResizeHandle
        label="Width of the template panel"
        edge="right"
        width={shownWidth}
        minWidth={MIN_WIDTH_PIXELS}
        maxWidth={MAX_WIDTH_PIXELS}
        onDrag={(newWidth) => (draggedWidth = newWidth)}
        onResize={resize}
    />
</aside>

<Menu anchor={menu?.point ?? null} groups={menuGroups} onClose={() => (menu = null)} />
