<script lang="ts">
    import { onMount, tick, untrack } from "svelte";
    import Button from "../controls/Button.svelte";
    import { readClipboard } from "../disk/clipboard";
    import DocumentForm from "../form/DocumentForm.svelte";
    import type { Edit } from "../document/edits";
    import type { SearchDirection, SearchQuery } from "../document/search";
    import type { ValuePlace } from "../document/value-range";
    import JsonColumn from "./JsonColumn.svelte";
    import type { OpenFile } from "./open-file.svelte";
    import type { SearchSide } from "./search-side";
    import { startTimer } from "./profile";

    interface Props {
        file: OpenFile;
        /** Why another file was not opened. Empty when there is nothing to report. */
        errorMessage: string;
        /** Take the content from disk. */
        onReload: (file: OpenFile) => void;
        /** Take the settings from the sidecar. */
        onReloadSidecar: (file: OpenFile) => void;
        /** Height of the problems panel, in pixels. Null while it is closed. */
        problemsHeight: number | null;
        /** Receives the new height of the problems panel, in pixels. */
        onResizeProblems: (height: number) => void;
        /** Null while the search bar is closed. */
        searchQuery: SearchQuery | null;
        /** Side that the search bar is over. */
        searchSide: SearchSide;
        onSearch: (query: SearchQuery) => void;
        onCloseSearch: () => void;
        /** Text to put in the place of the searched one. Null while the row for it is closed. */
        replaceText: string | null;
        onToggleReplace: () => void;
        onReplaceTextChange: (text: string) => void;
        /** Width of the side panel, in pixels. Null while it is closed. */
        panelWidth: number | null;
        onOpenPanel: () => void;
        /** Receives the new width of the side panel, in pixels. */
        onResizePanel: (width: number) => void;
        /** Part of the width that the JSON takes beside the form, in (0, 1). */
        jsonWidthFraction: number;
        onResizeJson: (widthFraction: number) => void;
    }

    const CHECK_PAUSE_MILLISECONDS = 300;

    let {
        file,
        errorMessage,
        onReload,
        onReloadSidecar,
        problemsHeight,
        onResizeProblems,
        searchQuery,
        searchSide,
        onSearch,
        onCloseSearch,
        replaceText,
        onToggleReplace,
        onReplaceTextChange,
        panelWidth,
        onOpenPanel,
        onResizePanel,
        jsonWidthFraction,
        onResizeJson,
    }: Props = $props();

    let page = $state.raw<HTMLElement>();
    let form = $state<DocumentForm>();
    let jsonColumn = $state<JsonColumn>();
    let hiddenPlace: ValuePlace | null = null; // selected in the text while the form was not on screen

    const isFormShown = $derived(file.view !== "json");

    onMount(() => {
        void file.checkDisk();
    });

    // back in a tab, on another page of it, or back in the form, as the user left it
    $effect(() => {
        void file.templateKey;
        void isFormShown;
        untrack(() => {
            const { scrollTop } = file;
            document.getElementById(`row-${file.selectedId}`)?.focus({ preventScroll: true });
            page?.scrollTo({ top: scrollTop });
            if (isFormShown && hiddenPlace?.valueId === file.selectedId) {
                void form?.showRow(hiddenPlace);
            }
            hiddenPlace = null;
        });
    });

    // after a pause in typing
    $effect(() => {
        if (file.isChecked) {
            return;
        }
        const timer = setTimeout(() => file.checkProblems(), CHECK_PAUSE_MILLISECONDS);
        return () => clearTimeout(timer);
    });

    /**
     * Select another search result. Does nothing without results.
     *
     * @param direction - Way to go from the selected row.
     */
    export async function goToResult(direction: SearchDirection): Promise<void> {
        if (searchSide === "json") {
            jsonColumn?.goToResult(direction);
            return;
        }
        await form?.goToResult(direction);
    }

    /** Text that is selected in the JSON, empty without any and for one of several lines. */
    export function getSelectedText(): string {
        return jsonColumn?.getSelectedText() ?? "";
    }

    /** Show the JSON with the cursor where the draft must be fixed. Does nothing without a draft. */
    export async function goToMistake(): Promise<void> {
        file.showJson();
        await tick();
        jsonColumn?.goToMistake();
    }

    /** Collapse every object and list in the form and the JSON, whichever are on screen. The root stays open. */
    export function collapseAll(): void {
        if (isFormShown) {
            void form?.collapseAll();
        }
        jsonColumn?.collapseAll();
    }

    /** Open every object and list in the form and the JSON, whichever are on screen. */
    export function expandAll(): void {
        if (isFormShown) {
            void form?.expandAll();
        }
        jsonColumn?.expandAll();
    }

    /**
     * Go to an object or list in the form, which comes back on screen for it.
     *
     * @param place - Object or list to go to.
     */
    export async function goToHeading(place: ValuePlace): Promise<void> {
        file.showForm();
        await tick();
        await form?.goToHeading(place);
    }

    /** Look for values that could follow the template on screen. */
    export function findMatches(): void {
        form?.findMatches();
    }

    /** Show the JSON with the cursor at a field or item. */
    async function goToValue(valueId: number): Promise<void> {
        file.showJson();
        await tick();
        jsonColumn?.goToValue(valueId);
    }

    // follows the cursor in the text, which keeps the focus
    function selectPlace(place: ValuePlace | null): void {
        const valueId = place?.valueId ?? null;
        if (file.templateKey !== null || valueId === file.selectedId) {
            return; // the text is that of the data, not of a template
        }
        file.selectedId = valueId;
        if (place === null) {
            return;
        }
        if (isFormShown) {
            void form?.showRow(place);
        } else {
            hiddenPlace = place;
        }
    }

    function runEdit(edit: Edit, visit?: number): void {
        file.takeTyping();
        const stop = import.meta.env.MODE !== "production" ? startTimer("edit document") : null;
        file.edit(edit(file.document), visit);
        stop?.();
    }
</script>

{#snippet json()}
    <JsonColumn
        bind:this={jsonColumn}
        {file}
        formPage={page}
        widthFraction={jsonWidthFraction}
        onResize={onResizeJson}
        onSelect={selectPlace}
        searchQuery={searchSide === "json" ? searchQuery : null}
        {onSearch}
        {onCloseSearch}
        {replaceText}
        {onToggleReplace}
        {onReplaceTextChange}
    />
{/snippet}

<!-- a press may run an edit, which must see what was typed before it -->
<svelte:window onfocus={() => void file.checkDisk()} onpointerdowncapture={() => file.takeTyping()} />

<div class="gap-frame flex h-full flex-col">
    <h1 class="sr-only">{file.name}</h1>

    {#each [errorMessage, file.errorMessage] as message, index (index)}
        {#if message !== ""}
            <p role="alert" class="border-destructive bg-destructive/10 rounded-panel border px-4 py-2 wrap-anywhere">
                {message}
            </p>
        {/if}
    {/each}

    {#if file.outsideChange === "changed"}
        <div role="status" class="bg-background rounded-panel flex items-center gap-3 border px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                Another program changed {file.name}.
                {#if file.isUnsaved}
                    Reloading replaces your unsaved changes.
                {/if}
            </p>
            <Button onclick={() => onReload(file)}>Reload</Button>
        </div>
    {:else if file.outsideChange === "missing"}
        <p role="status" class="bg-background rounded-panel border px-4 py-2 wrap-anywhere">
            {file.name} was moved or deleted. Save to put it back.
        </p>
    {/if}

    {#if file.resetKeys.length > 0}
        <div role="status" class="bg-background rounded-panel flex items-center gap-3 border px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                Some settings in {file.resetKeys.map((key) => key || "the list").join(", ")} were reset because the file was
                changed outside Jastri.
            </p>
            <Button onclick={() => (file.resetKeys = [])}>Dismiss</Button>
        </div>
    {/if}

    <!-- reloading a changed data file takes the sidecar too -->
    {#if file.sidecarChange === "changed" && file.outsideChange !== "changed"}
        <div role="status" class="bg-background rounded-panel flex items-center gap-3 border px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                {file.sidecarName} holds other field settings.
                {#if file.isSidecarUnsaved}
                    Reloading replaces your unsaved ones.
                {/if}
            </p>
            <Button onclick={() => onReloadSidecar(file)}>Reload</Button>
        </div>
    {:else if file.sidecarChange === "missing" && file.isSidecarUnsaved}
        <p role="status" class="bg-background rounded-panel border px-4 py-2 wrap-anywhere">
            {file.sidecarName} was moved or deleted. Save to put it back.
        </p>
    {:else if file.sidecar.kind === "unreadable"}
        <p role="status" class="bg-background rounded-panel border px-4 py-2 wrap-anywhere">
            Field settings were not loaded. {file.sidecar.errorMessage}
        </p>
    {/if}

    <DocumentForm
        bind:this={form}
        bind:page
        fileName={file.name}
        document={file.document}
        templateKey={file.templateKey}
        openIds={file.openIds}
        {isFormShown}
        onShowForm={() => file.showForm()}
        json={file.view === "form" ? undefined : json}
        hasDraft={file.draft !== null}
        onGoToMistake={() => void goToMistake()}
        onGoToValue={(valueId) => void goToValue(valueId)}
        selectedId={file.selectedId}
        problemList={file.problemList}
        {problemsHeight}
        {onResizeProblems}
        searchQuery={searchSide === "form" ? searchQuery : null}
        {onSearch}
        {onCloseSearch}
        {replaceText}
        {onToggleReplace}
        {onReplaceTextChange}
        {panelWidth}
        onSelect={(id) => (file.selectedId = id)}
        onScroll={(scrollTop) => (file.scrollTop = scrollTop)}
        onEdit={runEdit}
        onShowTemplate={(key) => file.showTemplate(key)}
        onReadClipboard={readClipboard}
        {onOpenPanel}
        {onResizePanel}
    />
</div>
