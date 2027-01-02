import { defaultKeymap } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Transaction } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import scrollBarStyles from "../controls/scroll-bar.css?inline";
import { findTextChange } from "../document/text-change";

/** How a code editor starts, and whom it tells. */
export interface CodeEditorOptions {
    /** Name for screen readers. */
    readonly label: string;
    /** Language, look, and keys of this editor. They go before the shared ones. */
    readonly extensions: Extension;
    /** Offset in the text of the first line to show. The start of the text by default. */
    readonly topOffset?: number;
    /** Whether the text takes the focus when its host gets it, as by an id. */
    readonly takesHostFocus?: boolean;
    /** Receives whether the typing starts a new undo step, as it comes after a pause or at another place. */
    readonly onType: (isNewStep: boolean) => void;
}

const STEP_PAUSE_MILLISECONDS = 500; // as in the history of CodeMirror

const COLORS = HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--color-code-key)" },
    { tag: tags.string, color: "var(--color-code-text)" },
    { tag: tags.number, color: "var(--color-code-number)" },
    { tag: [tags.bool, tags.null, tags.self], color: "var(--color-code-constant)" },
    { tag: tags.function(tags.name), color: "var(--color-code-function)" },
    { tag: tags.comment, color: "var(--color-code-comment)" },
]);

const LOOK = EditorView.theme({
    "&": { color: "var(--color-foreground)", fontSize: "var(--text-sm)" },
    "&.cm-focused": { outline: "none" }, // the cursor shows the focus
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.5" },
    ".cm-content": { caretColor: "var(--color-foreground)" },
    "&.cm-focused .cm-matchingBracket": {
        backgroundColor: "var(--color-code-bracket)",
        outline: "1px solid var(--color-border)",
    },
    "&.cm-focused .cm-nonmatchingBracket": { backgroundColor: "transparent" }, // the mistake has a mark of its own
    ".cm-mistake": { textDecoration: "underline wavy var(--color-destructive)", textDecorationSkipInk: "none" },
    ".cm-tooltip": {
        maxWidth: "300px",
        padding: "4px 8px",
        border: "none",
        borderRadius: "6px",
        backgroundColor: "var(--color-tooltip)",
        color: "var(--color-tooltip-foreground)",
        fontFamily: "var(--font-sans)",
        fontSize: "var(--text-xs)",
    },
});

/**
 * Text editor with colors, drawn inside an element. It has no undo of its own.
 *
 * @param host - Element to fill. It must not have a shadow root yet.
 * @param text - Text to show, with `\n` as line ending.
 * @param options - How it starts, and whom it tells.
 * @returns Editor. The caller destroys it.
 */
export function buildCodeEditor(host: HTMLElement, text: string, options: CodeEditorOptions): EditorView {
    // CodeMirror adds a <style> element to a page, which the content security policy blocks. Not to a shadow root
    const parent = host.attachShadow({ mode: "open", delegatesFocus: options.takesHostFocus });
    const scrollBarSheet = new CSSStyleSheet(); // the styles of the page end at a shadow root
    scrollBarSheet.replaceSync(scrollBarStyles);
    parent.adoptedStyleSheets = [scrollBarSheet];

    const top = Math.min(options.topOffset ?? 0, text.length); // the text may be shorter than last time
    return new EditorView({
        doc: text,
        extensions: [
            options.extensions,
            syntaxHighlighting(COLORS),
            keymap.of(defaultKeymap),
            LOOK,
            EditorView.contentAttributes.of({ "aria-label": options.label }),
            followTyping(options.onType),
            blockOwnUndo,
        ],
        parent,
        scrollTo: EditorView.scrollIntoView(top, { y: "start", yMargin: 0 }),
    });
}

/**
 * Change the text to another one. Only the part that differs changes, so the cursor and the scroll position stay.
 * While the user is in the text, as after an undo, the cursor goes to the change.
 *
 * @param editor - Editor to change.
 * @param text - New text, with `\n` as line ending.
 */
export function showText(editor: EditorView, text: string): void {
    const change = findTextChange(editor.state.doc.toString(), text);
    if (change === null) {
        return;
    }
    const isInText = editor.hasFocus;
    editor.dispatch({
        changes: change,
        selection: isInText ? { anchor: change.from + change.insert.length } : undefined,
        scrollIntoView: isInText,
        annotations: Transaction.remote.of(true), // not typed by the user
    });
}

const blockOwnUndo = EditorView.domEventHandlers({
    beforeinput: (event) => event.inputType.startsWith("history"), // the web view would undo without the document
});

function followTyping(onType: (isNewStep: boolean) => void): Extension {
    let typedAt = 0;
    let typedHead = -1;
    return EditorView.updateListener.of(({ docChanged, startState, state, transactions }) => {
        const isRemote = transactions.some((transaction) => transaction.annotation(Transaction.remote) === true);
        if (!docChanged || isRemote) {
            return;
        }
        const now = performance.now();
        const isReplace = transactions.some((transaction) => transaction.isUserEvent("input.replace"));
        const isMoved = startState.selection.main.head !== typedHead;
        onType(isReplace || isMoved || now - typedAt > STEP_PAUSE_MILLISECONDS);
        typedAt = now;
        typedHead = isReplace ? -1 : state.selection.main.head; // typing after a replace is a step of its own
    });
}
