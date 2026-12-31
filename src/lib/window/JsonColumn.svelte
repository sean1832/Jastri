<script lang="ts">
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import { toast } from "svelte-sonner";
    import type { SearchDirection, SearchQuery } from "../document/search";
    import type { ValuePlace } from "../document/value-range";
    import { showLockMessage } from "../form/lock-message";
    import { buildReplaceMessage } from "../form/replace-message";
    import SearchBar from "../form/SearchBar.svelte";
    import type { ReplaceProblem } from "../form/SearchBar.svelte";
    import { findSearchSpace } from "../form/search-space";
    import { buildVisit } from "../form/visit";
    import JsonView from "../json-view/JsonView.svelte";
    import type { TextResults } from "../json-view/text-search";
    import JsonHeader from "./JsonHeader.svelte";
    import type { OpenFile } from "./open-file.svelte";
    import { findFollowingTop, followScrolling, pickGuidingRows } from "./scroll-link";
    import type { LinkedRow, ScrollLeader } from "./scroll-link";

    interface Props {
        file: OpenFile;
        /** Area that scrolls the form. Undefined while the form is not on screen. */
        formPage: HTMLElement | undefined;
        /** Part of the width that the column takes beside the form, in (0, 1). */
        widthFraction: number;
        /** Receives the new part of the width. */
        onResize: (widthFraction: number) => void;
        /** Put the file on one line. Not yet confirmed when it has comments. */
        onMinify: (file: OpenFile) => void;
        /** Receives the value at the cursor when the user moves it. Null for one without a row. */
        onSelect: (place: ValuePlace | null) => void;
        /** Null while the search bar is not over the JSON. */
        searchQuery: SearchQuery | null;
        onSearch: (query: SearchQuery) => void;
        onCloseSearch: () => void;
        /** Text to put in the place of the searched one. Null while the row for it is closed. */
        replaceText: string | null;
        onToggleReplace: () => void;
        onReplaceTextChange: (text: string) => void;
    }

    // the smallest window has room for both and the side panel
    const MIN_WIDTH_PIXELS = 180;
    const FORM_MIN_WIDTH_PIXELS = 234; // as in DocumentForm

    let {
        file,
        formPage,
        widthFraction,
        onResize,
        onMinify,
        onSelect,
        searchQuery,
        onSearch,
        onCloseSearch,
        replaceText,
        onToggleReplace,
        onReplaceTextChange,
    }: Props = $props();

    let column = $state.raw<HTMLElement>();
    let draggedFraction = $state<number | null>(null);
    let shownWidth = $state(0);
    let fullWidth = $state(0); // of the form and the column
    let jsonView = $state<JsonView>();
    let visit = buildVisit();

    let results = $state.raw<TextResults>({ count: 0, selectedNumber: null });

    const isBesideForm = $derived(file.view === "both");
    const replaceProblem: ReplaceProblem | null = $derived(file.isLocked ? "lockedText" : null);
    const searchSpace = $derived.by(() => {
        if (searchQuery === null) {
            return 0;
        }
        return findSearchSpace(replaceText !== null, replaceProblem !== null);
    });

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

    // the text is that of the data, so it does not follow the page of a template
    $effect(() => {
        const textScroller = jsonView?.getScroller();
        if (formPage == null || textScroller === undefined || file.templateKey !== null) {
            return;
        }
        const page = formPage;
        return followScrolling(page, textScroller, (leader) => scrollOtherSide(leader, page, textScroller));
    });

    /** Put the cursor where the draft must be fixed. Does nothing without a draft. */
    export function goToMistake(): void {
        jsonView?.goToMistake();
    }

    /**
     * Put the cursor at a field or item, and select it. Does nothing while there is a draft.
     *
     * @param valueId - Id of the value.
     */
    export function goToValue(valueId: number): void {
        jsonView?.goToValue(valueId);
    }

    /**
     * Select another search result in the text. Does nothing without results.
     *
     * @param direction - Way to go from the selection.
     */
    export function goToResult(direction: SearchDirection): void {
        jsonView?.goToResult(direction);
    }

    /** Selected text, empty without any and for one of several lines. */
    export function getSelectedText(): string {
        return jsonView?.getSelectedText() ?? "";
    }

    function scrollOtherSide(leader: ScrollLeader, page: HTMLElement, textScroller: HTMLElement): void {
        const rows = findLinkedRows(page);
        if (rows.length === 0) {
            return; // a draft, or no rows at all
        }
        if (leader === "form") {
            jsonView?.scrollTo(findFollowingTop(rows, leader, page.scrollTop));
        } else {
            page.scrollTop = findFollowingTop(rows, leader, textScroller.scrollTop);
        }
    }

    // rows of missing fields have no line in the text
    function findLinkedRows(page: HTMLElement): LinkedRow[] {
        const pageTop = page.getBoundingClientRect().top - page.scrollTop;
        const rows: LinkedRow[] = [];
        for (const row of page.querySelectorAll('[id^="row-"]')) {
            const textTop = jsonView?.findTop(Number(row.id.slice("row-".length)));
            if (textTop !== undefined) {
                rows.push({ formTop: row.getBoundingClientRect().top - pageTop, textTop });
            }
        }
        return pickGuidingRows(rows);
    }

    function closeSearch(): void {
        onCloseSearch();
        jsonView?.focus();
    }

    function replaceSelected(): void {
        if (replaceText !== null && replaceProblem === null) {
            jsonView?.replaceSelected(replaceText);
        }
    }

    function replaceAll(): void {
        if (replaceText === null || replaceProblem !== null) {
            return;
        }
        const replacedCount = jsonView?.replaceAll(replaceText) ?? 0;
        toast(buildReplaceMessage({ replacedCount, skippedKeyCount: 0, skippedValueCount: 0 }), { id: "replace" });
    }

    function type(readText: () => string, isNewStep: boolean): void {
        if (isNewStep) {
            visit = buildVisit();
        }
        file.typeText(readText, visit);
    }

    function resize(width: number): void {
        draggedFraction = null;
        onResize(width / fullWidth);
    }
</script>

<section
    bind:this={column}
    bind:offsetWidth={shownWidth}
    aria-label="JSON"
    class={["relative min-w-45", !isBesideForm && "flex-1"]}
    style:width={isBesideForm ? `${(draggedFraction ?? widthFraction) * 100}%` : null}
>
    {#if isBesideForm}
        <ResizeHandle
            label="Width of the JSON"
            size={shownWidth}
            minSize={MIN_WIDTH_PIXELS}
            maxSize={fullWidth - FORM_MIN_WIDTH_PIXELS}
            onDrag={(width) => (draggedFraction = width / fullWidth)}
            onResize={resize}
            class="top-8 -left-0.75"
        />
        <!-- starts below the header, as the shown tab runs into that row -->
        <div class="pointer-events-none absolute top-8 bottom-0 left-0 border-l"></div>
    {/if}
    <div class={["flex h-full flex-col", isBesideForm && "pl-px"]}>
        <JsonHeader
            {file}
            {onMinify}
            onCollapseAll={() => jsonView?.collapseAll()}
            onExpandAll={() => jsonView?.expandAll()}
        />
        <div class="min-h-0 flex-1">
            <JsonView
                bind:this={jsonView}
                label={`JSON of ${file.name}`}
                content={file.draft ?? file.document}
                onReadText={() => file.text}
                isChecked={file.isChecked}
                isReadOnly={file.isLocked}
                selectedId={file.selectedId}
                markedId={file.jsonMarkedId}
                onMark={(id) => (file.jsonMarkedId = id)}
                {onSelect}
                foldedIds={file.jsonFoldedIds}
                onKeepFolds={(foldedIds) => (file.jsonFoldedIds = foldedIds)}
                {searchQuery}
                {searchSpace}
                onFind={(newResults) => (results = newResults)}
                topOffset={file.jsonTopOffset}
                onScroll={(topOffset) => (file.jsonTopOffset = topOffset)}
                onType={type}
                onBlockedType={showLockMessage}
                onLeave={() => file.takeTyping()}
            />
        </div>
    </div>
    {#if searchQuery !== null}
        <!-- floats below the header, beside the scroll bar. In a narrow column it runs over the form -->
        <div class="absolute top-10 right-5 z-10 w-116">
            <SearchBar
                query={searchQuery}
                hasScopes={false}
                resultCount={results.count}
                resultNumber={results.selectedNumber}
                {onSearch}
                onMove={goToResult}
                onClose={closeSearch}
                {replaceText}
                {replaceProblem}
                {onToggleReplace}
                {onReplaceTextChange}
                onReplace={replaceSelected}
                onReplaceAll={replaceAll}
            />
        </div>
    {/if}
</section>
