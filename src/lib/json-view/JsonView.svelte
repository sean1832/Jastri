<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import { onMount, tick, untrack } from "svelte";
    import type { JastriDocument } from "../document/document";
    import { isDraft } from "../document/draft";
    import type { Draft } from "../document/draft";
    import { findValueRanges, isSameJson } from "../document/json";
    import { findValueAt } from "../document/value-range";
    import type { ValuePlace, ValueRange } from "../document/value-range";
    import { findEntryColumn } from "./cursor-column";
    import * as folds from "./folding";
    import { findEditorOffset, findEditorStarts, findFileOffset, readEditorText, writeEditorText } from "./line-breaks";
    import { markSelection } from "./selection-mark";
    import { buildTextEditor, goToOffset, setReadOnly, showMistake, showText } from "./text-editor";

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
        /** Ids of the groups and lists that are collapsed at the start. */
        foldedIds: ReadonlySet<number>;
        /** Receives the ids of those that are collapsed when this view goes away. */
        onKeepFolds: (foldedIds: ReadonlySet<number>) => void;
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
    let cursorTimer: ReturnType<typeof setTimeout> | undefined;
    let selectedAt = -Infinity; // when the cursor last selected a row
    let waitingFolds: ReadonlySet<number> | null = null; // until a document shows, as a draft has no places for them
    let foundStarts: { readonly document: JastriDocument; readonly starts: ReadonlyMap<number, number> } | undefined;
    let foundRanges: { readonly document: JastriDocument; readonly ranges: readonly ValueRange[] } | undefined;

    onMount(() => {
        const { indentation } = findDocument();
        waitingFolds = foldedIds;
        fileText = onReadText();
        editor = buildTextEditor(host, writeEditorText(fileText), {
            label,
            indentation,
            topOffset,
            onScroll,
            onType: (isNewStep) => {
                hasTyping = true;
                onType(readTyped, isNewStep);
            },
            onBlockedType,
            onMoveCursor: followCursor,
        });
        show();
        return () => {
            clearTimeout(cursorTimer);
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

    /** Collapse every group and list inside the root. */
    export function collapseAll(): void {
        if (editor !== undefined) {
            folds.collapseAll(editor);
        }
    }

    /** Open every group and list. */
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
            fileText = newText;
            showText(editor, writeEditorText(newText));
        }
        shownContent = content;
        if (!isDraft(content) && (foundRanges === undefined || !isSameJson(foundRanges.document, content))) {
            const groups = folds.findFoldableGroups(editor.state.doc, fileText, findRanges(content));
            folds.showFoldableGroups(editor, groups, oldFolds);
            waitingFolds = null;
        }
        markSelected();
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
        if (editor === undefined || !editor.hasFocus || isOld || isDraft(content)) {
            return;
        }
        selectedAt = performance.now();
        const { head } = editor.state.selection.main;
        const line = editor.state.doc.lineAt(head);
        const offset = findFileOffset(fileText, line.from + findEntryColumn(line.text, head - line.from));
        const place = findValueAt(findRanges(content), offset);
        onSelect(place === undefined || place.containerIds.length === 0 ? null : place);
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
    onfocusin={showNewContent}
    onclick={followCursor}
    onfocusout={onLeave}
></div>
