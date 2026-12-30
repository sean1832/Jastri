<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import { onMount } from "svelte";
    import { writeJson } from "../document/json";
    import type { JsonFile } from "../document/json";
    import { findTextChange } from "../document/text-change";
    import { buildTextEditor } from "./text-editor";

    interface Props {
        /** Name for screen readers. */
        label: string;
        content: JsonFile;
        /** Offset in the text of the first line to show at the start. */
        topOffset: number;
        /** Receives the offset in the text of the first line on screen. */
        onScroll: (topOffset: number) => void;
    }

    const UPDATE_PAUSE_MILLISECONDS = 120;

    let { label, content, topOffset, onScroll }: Props = $props();

    let host: HTMLElement;
    let editor: EditorView | undefined;
    let shownContent: JsonFile | undefined;
    let shownText = "";

    onMount(() => {
        shownContent = content;
        shownText = writeText(content);
        editor = buildTextEditor(host, shownText, { label, topOffset, onScroll });
        return () => editor?.destroy();
    });

    // after a pause in typing, as writing a large file takes a while
    $effect(() => {
        const newContent = content;
        if (newContent === shownContent) {
            return;
        }
        const timer = setTimeout(() => show(newContent), UPDATE_PAUSE_MILLISECONDS);
        return () => clearTimeout(timer);
    });

    // changes only what differs, so the cursor and the scroll position stay
    function show(newContent: JsonFile): void {
        const newText = writeText(newContent);
        const change = findTextChange(shownText, newText);
        shownContent = newContent;
        shownText = newText;
        if (change !== null) {
            editor?.dispatch({ changes: change });
        }
    }

    // CodeMirror holds every line break as \n
    function writeText(file: JsonFile): string {
        return writeJson(file).replaceAll(/\r\n?/g, "\n");
    }
</script>

<!-- the form leaves the keys and the clipboard of this element alone -->
<div bind:this={host} id="json-view" class="h-full"></div>
