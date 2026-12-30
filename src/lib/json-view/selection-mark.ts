import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import type { Extension, Text } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import type { DecorationSet } from "@codemirror/view";
import { buildUnfoldEffects } from "./folding";

/** Part of the text in the editor. */
export interface TextRange {
    readonly from: number;
    readonly to: number;
}

/** Where the value of the selected row is marked. */
interface SelectionMark extends TextRange {
    /** False for a value that shares a line with another one, such as in `[1, 2]`. Only the value is marked then. */
    readonly isWholeLines: boolean;
}

const LOOK = EditorView.theme({
    ".cm-selectedLine, .cm-selectedValue": { backgroundColor: "var(--color-muted)" }, // as a selected row
});
const LINE_MARK = Decoration.line({ class: "cm-selectedLine" });
const VALUE_MARK = Decoration.mark({ class: "cm-selectedValue" });

const moveMark = StateEffect.define<TextRange | null>();

const mark = StateField.define<SelectionMark | null>({
    create: () => null,
    update(oldMark, { changes, effects, state }) {
        let newMark = oldMark;
        if (newMark !== null && !changes.empty) {
            newMark = { ...newMark, from: changes.mapPos(newMark.from, -1), to: changes.mapPos(newMark.to, 1) };
        }
        for (const effect of effects) {
            if (effect.is(moveMark)) {
                newMark = effect.value && { ...effect.value, isWholeLines: hasOwnLines(state.doc, effect.value) };
            }
        }
        return newMark;
    },
});

/** Mark of the value in the selected row of the form. */
export const selectionMark: Extension = [mark, EditorView.decorations.of(buildMarks), LOOK];

/**
 * Mark a value, and bring it on screen while the user is not in the text.
 *
 * @param editor - Editor to change.
 * @param range - Field or item to mark. Null for none.
 * @param isRevealed - Whether to scroll to it when it is off screen, and to open the collapsed objects around it.
 */
export function markSelection(editor: EditorView, range: TextRange | null, isRevealed: boolean): void {
    const effects: StateEffect<unknown>[] = [moveMark.of(range)];
    if (range !== null && isRevealed) {
        effects.push(...buildUnfoldEffects(editor.state, range.from));
        effects.push(
            EditorView.scrollIntoView(range.from, { y: isOnScreen(editor, range.from) ? "nearest" : "center" }),
        );
    }
    editor.dispatch({ effects });
}

/**
 * Whether nothing else is on the lines of a value, except a comma and a `//` comment after it.
 *
 * @param text - Text of the editor.
 * @param range - Field or item.
 * @returns False when it shares a line.
 */
export function hasOwnLines(text: Text, { from, to }: TextRange): boolean {
    const before = text.sliceString(text.lineAt(from).from, from);
    const after = text.sliceString(to, text.lineAt(to).to);
    return before.trim() === "" && /^\s*,?\s*(?:\/\/.*)?$/.test(after);
}

/**
 * Whether a line can be seen. One below the search bar cannot.
 *
 * @param editor - Editor to look at.
 * @param offset - Offset of a place in the line.
 * @returns False for a line that is partly off screen.
 */
export function isOnScreen(editor: EditorView, offset: number): boolean {
    const { top, bottom } = editor.lineBlockAt(offset);
    const { scrollTop, clientHeight } = editor.scrollDOM;
    const searchSpace = editor.documentPadding.top; // as high as the bar
    return top >= scrollTop && bottom + searchSpace <= scrollTop + clientHeight;
}

// only for the lines on screen, as an object can have very many
function buildMarks(editor: EditorView): DecorationSet {
    const { state, visibleRanges } = editor;
    const selected = state.field(mark);
    if (selected === null) {
        return Decoration.none;
    }
    if (!selected.isWholeLines) {
        const isEmpty = selected.from === selected.to;
        return isEmpty ? Decoration.none : Decoration.set(VALUE_MARK.range(selected.from, selected.to));
    }
    const marks = new RangeSetBuilder<Decoration>();
    let markedTo = -1;
    for (const visible of visibleRanges) {
        let position = Math.max(visible.from, selected.from, markedTo + 1);
        while (position <= Math.min(visible.to, selected.to)) {
            const line = state.doc.lineAt(position);
            marks.add(line.from, line.from, LINE_MARK);
            markedTo = line.to;
            position = line.to + 1;
        }
    }
    return marks.finish();
}
