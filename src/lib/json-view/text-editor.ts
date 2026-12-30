import { standardKeymap } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import scrollBarStyles from "../controls/scroll-bar.css?inline";
import { jsonLanguage } from "./json-language";

/** How a text editor starts. */
export interface TextEditorOptions {
    /** Name for screen readers. */
    readonly label: string;
    /** Offset in the text of the first line to show. */
    readonly topOffset: number;
    /** Receives the offset in the text of the first line on screen. */
    readonly onScroll: (topOffset: number) => void;
}

const BRACKET_DISTANCE_MAX = 100_000; // characters, a longer search makes the cursor slow

const COLORS = HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--color-json-key)" },
    { tag: tags.string, color: "var(--color-json-text)" },
    { tag: tags.number, color: "var(--color-json-number)" },
    { tag: [tags.bool, tags.null], color: "var(--color-json-constant)" },
    { tag: tags.comment, color: "var(--color-json-comment)" },
]);

const LOOK = EditorView.theme({
    "&": { height: "100%", color: "var(--color-foreground)", fontSize: "var(--text-sm)" },
    "&.cm-focused": { outline: "none" }, // the cursor shows the focus
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.5" },
    ".cm-content": { padding: "0", caretColor: "var(--color-foreground)" },
    ".cm-line": { padding: "0 16px 0 4px" },
    ".cm-gutters": {
        border: "none",
        backgroundColor: "var(--color-background)", // the text scrolls below it
        color: "var(--color-muted-foreground)",
    },
    ".cm-lineNumbers .cm-gutterElement": { minWidth: "44px", padding: "0 12px 0 8px" },
    "&.cm-focused .cm-matchingBracket": {
        backgroundColor: "var(--color-json-bracket)",
        outline: "1px solid var(--color-border)",
    },
});

const EXTENSIONS: Extension = [
    lineNumbers(),
    bracketMatching({ brackets: "[]{}", maxScanDistance: BRACKET_DISTANCE_MAX }),
    jsonLanguage,
    syntaxHighlighting(COLORS),
    keymap.of(standardKeymap),
    EditorState.readOnly.of(true),
    LOOK,
];

/**
 * Text editor for JSON, drawn inside an element.
 *
 * @param host - Element to fill. It must not have a shadow root yet.
 * @param text - Text to show, with `\n` as line ending.
 * @param options - How it starts.
 * @returns Editor. The caller destroys it.
 */
export function buildTextEditor(host: HTMLElement, text: string, options: TextEditorOptions): EditorView {
    // CodeMirror adds a <style> element to a page, which the content security policy blocks. Not to a shadow root
    const parent = host.attachShadow({ mode: "open" });
    const scrollBarSheet = new CSSStyleSheet(); // the styles of the page end at a shadow root
    scrollBarSheet.replaceSync(scrollBarStyles);
    parent.adoptedStyleSheets = [scrollBarSheet];

    const top = Math.min(options.topOffset, text.length); // the text may be shorter than last time
    const editor = new EditorView({
        doc: text,
        extensions: [EXTENSIONS, EditorView.contentAttributes.of({ "aria-label": options.label })],
        parent,
        scrollTo: EditorView.scrollIntoView(top, { y: "start", yMargin: 0 }),
    });
    editor.scrollDOM.addEventListener("scroll", () => {
        options.onScroll(editor.lineBlockAtHeight(editor.scrollDOM.scrollTop).from);
    });
    return editor;
}
