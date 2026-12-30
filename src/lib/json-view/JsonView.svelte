<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import { onMount, tick } from "svelte";
    import type { JastriDocument } from "../document/document";
    import { isDraft } from "../document/draft";
    import type { Draft } from "../document/draft";
    import { findEditorOffset, readEditorText, writeEditorText } from "./line-breaks";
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

    let {
        label,
        content,
        onReadText,
        isChecked,
        isReadOnly,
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

    onMount(() => {
        const { indentation } = findDocument();
        fileText = onReadText();
        editor = buildTextEditor(host, writeEditorText(fileText), {
            label,
            indentation,
            topOffset,
            onScroll,
            onType: (isNewStep) => onType(readTyped, isNewStep),
            onBlockedType,
        });
        show();
        return () => {
            onLeave(); // reads the last typing while the editor is still there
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
            show(); // an undo, or what the user typed here
            return;
        }
        const timer = setTimeout(show, UPDATE_PAUSE_MILLISECONDS);
        return () => clearTimeout(timer);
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

    function showNewContent(): void {
        if (content !== shownContent) {
            show();
        }
    }

    function show(): void {
        if (editor === undefined) {
            return;
        }
        const newText = onReadText();
        if (newText !== fileText) {
            fileText = newText;
            showText(editor, writeEditorText(newText));
        }
        shownContent = content;
    }

    function readTyped(): string {
        if (editor !== undefined) {
            fileText = readEditorText(fileText, editor.state.doc.toString(), findDocument().lineEnding);
            shownContent = undefined;
            // an undo right after the typing leads back to the same content, which no effect would notice
            void tick().then(showNewContent);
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
    onfocusout={onLeave}
></div>
