<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import { onMount, tick, untrack } from "svelte";
    import { showText } from "../code-editor/code-editor";
    import type { JastriDocument } from "../document/document";
    import { isDraft } from "../document/draft";
    import type { Draft } from "../document/draft";
    import { findValueRanges, isSameJson } from "../document/json";
    import { findTextPlaces } from "../document/search";
    import type { SearchDirection, SearchQuery } from "../document/search";
    import { isOnOneLine } from "../document/spacing";
    import { findSameOffset, findValueAt } from "../document/value-range";
    import type { ValuePlace, ValueRange } from "../document/value-range";
    import { findEntryColumn } from "./cursor-column";
    import * as folds from "./folding";
    import { findEditorOffset, findEditorStarts, findFileOffset, readEditorText, writeEditorText } from "./line-breaks";
    import { markSelection } from "./selection-mark";
    import {
        buildTextEditor,
        goToOffset,
        replaceText,
        selectText,
        setIndentation,
        setReadOnly,
        showMistake,
        showNewLayout,
    } from "./text-editor";
    import type { TextPosition } from "./text-editor";
    import { findNextPlace, findSelectedNumber, highlightText } from "./text-search";
    import type { TextResults } from "./text-search";

    interface Props {
        /** Name for screen readers. */
        label: string;
        content: JastriDocument | Draft;
        /** Gives the text of the content. Slow for a large file. */
        onReadText: () => string;
        /** Whether the problems are those of the content. A draft that is still typed keeps the old mark until then. */
        isChecked: boolean;
        isReadOnly: boolean;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Id of the value that was marked last, before this view was on screen. It is not scrolled to again. */
        markedId: number | null;
        /** Receives the id of the value that is marked now. */
        onMark: (id: number | null) => void;
        /** Receives the value at the cursor when the user moves it. Null outside the data, and in the root itself. */
        onSelect: (place: ValuePlace | null) => void;
        /** Ids of the objects and lists that are collapsed at the start. */
        foldedIds: ReadonlySet<number>;
        /** Receives the ids of those that are collapsed when this view goes away. */
        onKeepFolds: (foldedIds: ReadonlySet<number>) => void;
        /** Text to find and highlight. Null while the search bar is not over the text. */
        searchQuery: SearchQuery | null;
        /** Space above the first line for the search bar, in pixels. */
        searchSpace: number;
        /** Receives the results after a change of the search, the text, or the selection. */
        onFind: (results: TextResults) => void;
        /** Offset in the editor of the first line to show at the start. */
        topOffset: number;
        /** Receives the offset in the editor of the first line on screen. */
        onScroll: (topOffset: number) => void;
        /** Receives a way to read the typed text, and whether the typing starts a new undo step. */
        onType: (readText: () => string, isNewStep: boolean) => void;
        /** The user tried to type while the text is read-only. */
        onBlockedType: () => void;
        /** The focus left the text. */
        onLeave: () => void;
    }

    const UPDATE_PAUSE_MILLISECONDS = 120;
    const FIND_PAUSE_MILLISECONDS = 120; // a search of a large file takes a while
    const SELECT_INTERVAL_MILLISECONDS = 100; // a held arrow key passes many rows

    let {
        label,
        content,
        onReadText,
        isChecked,
        isReadOnly,
        selectedId,
        markedId,
        onMark,
        onSelect,
        foldedIds,
        onKeepFolds,
        searchQuery,
        searchSpace,
        onFind,
        topOffset,
        onScroll,
        onType,
        onBlockedType,
        onLeave,
    }: Props = $props();

    let host: HTMLElement;
    let editor: EditorView | undefined;
    let shownContent: JastriDocument | Draft | undefined;
    let fileText = ""; // with the line endings of the file, without typing that was not read yet
    let hasTyping = false; // that was not read yet
    let shownIndentation = "";
    let cursorTimer: ReturnType<typeof setTimeout> | undefined;
    let selectedAt = -Infinity; // when the cursor last selected a row
    let isCursorInSearch = false; // moved by a search, while the focus is in the search bar
    let places: readonly number[] = []; // offsets in the editor where the search results start
    let hasOldPlaces = false; // the text changed since
    let placesTimer: ReturnType<typeof setTimeout> | undefined;
    let shownSearchSpace = 0;
    let waitingFolds: ReadonlySet<number> | null = null; // until a document shows, as a draft has no places for them
    let foldableDocument: JastriDocument | undefined; // whose objects and lists can be collapsed now
    let foundStarts: { readonly document: JastriDocument; readonly starts: ReadonlyMap<number, number> } | undefined;
    let foundRanges: { readonly document: JastriDocument; readonly ranges: readonly ValueRange[] } | undefined;

    onMount(() => {
        shownIndentation = findDocument().indentation;
        waitingFolds = foldedIds;
        fileText = onReadText();
        editor = buildTextEditor(host, writeEditorText(fileText), {
            label,
            indentation: shownIndentation,
            topOffset,
            onScroll,
            onType: (isNewStep) => {
                hasTyping = true;
                onType(readTyped, isNewStep);
            },
            onBlockedType,
            onMoveCursor: followCursor,
            onChange: followSearch,
        });
        show();
        return () => {
            clearTimeout(cursorTimer);
            clearTimeout(placesTimer);
            onLeave(); // reads the last typing while the editor is still there
            if (editor !== undefined) {
                onKeepFolds(waitingFolds ?? folds.readFoldedIds(editor.state));
            }
            editor?.destroy();
            editor = undefined;
        };
    });

    // an edit in the form waits for a pause in typing, as the text of a large file takes a while
    $effect(() => {
        if (content === shownContent) {
            return;
        }
        if (editor?.hasFocus) {
            // an undo, or what the user typed here
            untrack(() => {
                show();
                followCursor();
            });
            return;
        }
        const timer = setTimeout(show, UPDATE_PAUSE_MILLISECONDS);
        return () => clearTimeout(timer);
    });

    $effect(() => {
        void selectedId;
        untrack(markSelected);
    });

    $effect(() => {
        if (editor !== undefined) {
            setReadOnly(editor, isReadOnly);
        }
    });

    $effect(() => {
        if (editor !== undefined) {
            highlightText(editor, searchQuery);
            untrack(findPlaces);
        }
    });

    // the lines on screen stay where they are
    $effect(() => {
        if (editor === undefined || searchSpace === shownSearchSpace) {
            return;
        }
        host.style.setProperty("--search-space", `${searchSpace}px`);
        editor.scrollDOM.scrollTop += searchSpace - shownSearchSpace;
        shownSearchSpace = searchSpace;
        editor.requestMeasure();
    });

    $effect(() => {
        if (editor === undefined) {
            return;
        }
        if (!isDraft(content)) {
            showMistake(editor, null);
            return;
        }
        if (isChecked) {
            const { message, position } = content.error;
            showMistake(editor, { message, offset: findEditorOffset(onReadText(), position) });
        }
    });

    /** Put the cursor where the text of a draft must be fixed. Does nothing without a draft. */
    export function goToMistake(): void {
        show();
        if (editor !== undefined && isDraft(content)) {
            goToOffset(editor, findEditorOffset(fileText, content.error.position));
        }
    }

    /**
     * Put the cursor at a field or item, and select it. Does nothing while there is a draft, as its places are unknown.
     *
     * @param valueId - Id of the value.
     */
    export function goToValue(valueId: number): void {
        show();
        const range = findRange(valueId);
        if (editor !== undefined && range !== undefined) {
            goToOffset(editor, findEditorOffset(fileText, range.from));
            followCursor();
        }
    }

    /**
     * Select another search result and its row. Does nothing without results. The focus stays where it is.
     *
     * @param direction - Way to go from the selection.
     */
    export function goToResult(direction: SearchDirection): void {
        if (editor === undefined || searchQuery === null) {
            return;
        }
        if (hasOldPlaces) {
            findPlaces();
        }
        const { length } = searchQuery.text;
        const from = findNextPlace(places, length, editor.state.selection.main, direction);
        if (from !== undefined) {
            isCursorInSearch = true;
            selectText(editor, { from, to: from + length });
            followCursor();
        }
    }

    /**
     * Put a text in the place of the selected search result, and go to the next one. When the selection is no result,
     * it only goes to one, so the user sees what would change.
     *
     * @param insert - Text to put in.
     */
    export function replaceSelected(insert: string): void {
        if (editor === undefined || searchQuery === null) {
            return;
        }
        if (hasOldPlaces) {
            findPlaces();
        }
        const { from, to } = editor.state.selection.main;
        if (findSelectedNumber(places, searchQuery.text.length, { from, to }) !== null) {
            replaceText(editor, [{ from, to }], insert);
        }
        goToResult("next");
    }

    /**
     * Put a text in the place of every search result.
     *
     * @param insert - Text to put in.
     * @returns Number of results that were replaced.
     */
    export function replaceAll(insert: string): number {
        if (editor === undefined || searchQuery === null) {
            return 0;
        }
        findPlaces();
        const { length } = searchQuery.text;
        const ranges = places.map((from) => ({ from, to: from + length }));
        if (ranges.length > 0) {
            replaceText(editor, ranges, insert);
        }
        return ranges.length;
    }

    /** Selected text, empty without any and for one of several lines. */
    export function getSelectedText(): string {
        if (editor === undefined) {
            return "";
        }
        const { from, to } = editor.state.selection.main;
        return editor.state.doc.lineAt(from).to < to ? "" : editor.state.sliceDoc(from, to);
    }

    /** Take the focus. */
    export function focus(): void {
        editor?.focus();
    }

    /** Collapse every object and list inside the root. */
    export function collapseAll(): void {
        if (editor !== undefined) {
            folds.collapseAll(editor);
        }
    }

    /** Open every object and list. */
    export function expandAll(): void {
        if (editor !== undefined) {
            folds.expandAll(editor);
        }
    }

    /** Element that scrolls the text. Undefined before the text is on screen. */
    export function getScroller(): HTMLElement | undefined {
        return editor?.scrollDOM;
    }

    /**
     * Scroll the text without moving the cursor.
     *
     * @param top - Distance from the top of the text, in pixels.
     */
    export function scrollTo(top: number): void {
        if (editor !== undefined) {
            editor.scrollDOM.scrollTop = top;
            editor.requestMeasure(); // draws the new lines in this frame, not in the next one
        }
    }

    /**
     * Where a field or item starts.
     *
     * @param valueId - Id of the value.
     * @returns Distance of its line from the top of the text, in pixels. Undefined for a value that is not in the text,
     *     and for all of them while there is a draft or typing that was not read yet.
     */
    export function findTop(valueId: number): number | undefined {
        if (editor === undefined || hasTyping || content !== shownContent || isDraft(content)) {
            return undefined;
        }
        if (foundStarts === undefined || !isSameJson(foundStarts.document, content)) {
            foundStarts = { document: content, starts: findEditorStarts(fileText, findRanges(content)) };
        }
        const start = foundStarts.starts.get(valueId);
        return start === undefined ? undefined : editor.lineBlockAt(start).top;
    }

    function showNewContent(): void {
        if (content !== shownContent) {
            show();
        }
    }

    function show(): void {
        if (editor === undefined) {
            return;
        }
        const oldFolds = waitingFolds ?? folds.readFoldedIds(editor.state);
        const newText = onReadText();
        if (newText !== fileText) {
            const position = findNewPosition(editor, newText);
            fileText = newText;
            if (position === null) {
                showText(editor, writeEditorText(newText));
            } else {
                showNewLayout(editor, writeEditorText(newText), position);
            }
        }
        const { indentation } = findDocument();
        if (indentation !== shownIndentation) {
            setIndentation(editor, indentation);
            shownIndentation = indentation;
        }
        shownContent = content;
        if (!isDraft(content) && (foldableDocument === undefined || !isSameJson(foldableDocument, content))) {
            const values = folds.findFoldableValues(editor.state.doc, fileText, findRanges(content));
            folds.showFoldableValues(editor, values, oldFolds);
            foldableDocument = content;
            waitingFolds = null;
        }
        markSelected();
    }

    // after a change of the indentation. Null after any other edit
    function findNewPosition(shownEditor: EditorView, newText: string): TextPosition | null {
        if (shownContent === undefined || isDraft(shownContent) || isDraft(content)) {
            return null;
        }
        const wasOnOneLine = isOnOneLine(shownContent);
        if (shownContent.indentation === content.indentation && wasOnOneLine === isOnOneLine(content)) {
            return null;
        }
        const oldRanges = findRanges(shownContent);
        const newRanges = findRanges(content);
        const findNewOffset = (offset: number): number => {
            return findEditorOffset(newText, findSameOffset(oldRanges, newRanges, findFileOffset(fileText, offset)));
        };
        const { doc, selection } = shownEditor.state;
        const topLine = doc.lineAt(shownEditor.lineBlockAtHeight(shownEditor.scrollDOM.scrollTop).from);
        return {
            cursor: findNewOffset(selection.main.head),
            top: findNewOffset(topLine.from + topLine.text.search(/\S|$/)),
            isAtCursor: wasOnOneLine, // the first line says nothing then
        };
    }

    function markSelected(): void {
        if (editor === undefined || content !== shownContent) {
            return; // the new content is shown soon, and then this runs again
        }
        const isNew = selectedId !== markedId;
        if (isDraft(content) && !isNew) {
            return; // the mark moves with the text
        }
        const range = selectedId === null ? undefined : findRange(selectedId);
        if (range === undefined) {
            markSelection(editor, null, false);
        } else {
            const from = findEditorOffset(fileText, range.from);
            const to = findEditorOffset(fileText, range.to);
            markSelection(editor, { from, to }, isNew && !editor.hasFocus);
        }
        if (isNew) {
            onMark(selectedId);
        }
    }

    function followSearch(isTextChanged: boolean): void {
        if (searchQuery === null) {
            return;
        }
        if (isTextChanged) {
            hasOldPlaces = true;
            clearTimeout(placesTimer);
            placesTimer = setTimeout(findPlaces, FIND_PAUSE_MILLISECONDS);
            return;
        }
        if (!hasOldPlaces) {
            tellResults();
        }
    }

    function findPlaces(): void {
        clearTimeout(placesTimer);
        hasOldPlaces = false;
        places = [];
        if (editor !== undefined && searchQuery !== null) {
            places = findTextPlaces(editor.state.doc.toString(), searchQuery);
            tellResults();
        }
    }

    function tellResults(): void {
        if (editor !== undefined && searchQuery !== null) {
            const selection = editor.state.selection.main;
            const selectedNumber = findSelectedNumber(places, searchQuery.text.length, selection);
            onFind({ count: places.length, selectedNumber });
        }
    }

    // at once after a single move, and at intervals while the cursor keeps moving
    function followCursor(): void {
        clearTimeout(cursorTimer);
        const pause = selectedAt + SELECT_INTERVAL_MILLISECONDS - performance.now();
        if (pause <= 0) {
            selectAtCursor();
            return;
        }
        cursorTimer = setTimeout(selectAtCursor, pause);
    }

    function selectAtCursor(): void {
        const isOld = hasTyping || content !== shownContent; // this runs again when the content is shown
        if (editor === undefined || isOld || isDraft(content) || (!editor.hasFocus && !isCursorInSearch)) {
            return;
        }
        selectedAt = performance.now();
        const { head } = editor.state.selection.main;
        const line = editor.state.doc.lineAt(head);
        const offset = findFileOffset(fileText, line.from + findEntryColumn(line.text, head - line.from));
        const place = findValueAt(findRanges(content), offset);
        const rowPlace = place === undefined || place.containerIds.length === 0 ? null : place;
        if (!editor.hasFocus) {
            onMark(rowPlace?.valueId ?? null); // else the text would scroll from the result to the start of the value
        }
        onSelect(rowPlace);
    }

    function takeFocus(): void {
        isCursorInSearch = false;
        showNewContent();
    }

    function findRange(valueId: number): ValueRange | undefined {
        return isDraft(content) ? undefined : findRanges(content).find((range) => range.valueId === valueId);
    }

    // kept until the next edit, as finding them is slow for a large file
    function findRanges(document: JastriDocument): readonly ValueRange[] {
        if (foundRanges === undefined || !isSameJson(foundRanges.document, document)) {
            foundRanges = { document, ranges: findValueRanges(document) };
        }
        return foundRanges.ranges;
    }

    function readTyped(): string {
        if (editor !== undefined) {
            hasTyping = false;
            fileText = readEditorText(fileText, editor.state.doc.toString(), findDocument().lineEnding);
            shownContent = undefined;
            // an undo right after the typing leads back to the same content, which no effect would notice
            void tick().then(() => {
                showNewContent();
                followCursor();
            });
        }
        return fileText;
    }

    function findDocument(): JastriDocument {
        return isDraft(content) ? content.document : content;
    }
</script>

<!-- the form leaves the keys and the clipboard of this element alone -->
<div
    bind:this={host}
    id="json-view"
    role="presentation"
    class="h-full"
    onfocusin={takeFocus}
    onclick={followCursor}
    onfocusout={onLeave}
></div>
