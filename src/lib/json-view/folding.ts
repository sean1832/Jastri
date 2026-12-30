import {
    codeFolding,
    foldEffect,
    foldGutter,
    foldService,
    foldedRanges,
    unfoldCode,
    unfoldEffect,
} from "@codemirror/language";
import { Compartment, EditorState, RangeSet, RangeValue, StateEffect, StateField } from "@codemirror/state";
import type { Extension, Text } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import ArrowIcon from "@lucide/svelte/icons/chevron-down";
import { mount } from "svelte";
import type { ValueRange } from "../document/value-range";
import { buildEditorOffsetFinder } from "./line-breaks";

/** A group or list on several lines, which can be collapsed to one. */
export interface FoldableGroup {
    readonly valueId: number;
    /** Offset after its opening bracket. */
    readonly from: number;
    /** Offset of its closing bracket. */
    readonly to: number;
}

class FoldableId extends RangeValue {
    override readonly endSide = 1; // text that is typed before the closing bracket belongs to the group

    constructor(readonly valueId: number) {
        super();
    }

    override eq(other: RangeValue): boolean {
        return other instanceof FoldableId && other.valueId === this.valueId;
    }
}

const setFoldables = StateEffect.define<RangeSet<FoldableId>>();

// they move with the text, so the arrows stay while the user types
const foldables = StateField.define<RangeSet<FoldableId>>({
    create: () => RangeSet.empty,
    update(oldFoldables, { changes, effects }) {
        let newFoldables = oldFoldables.map(changes);
        for (const effect of effects) {
            if (effect.is(setFoldables)) {
                newFoldables = effect.value;
            }
        }
        return newFoldables;
    },
});

const LOOK = EditorView.theme({
    ".cm-foldGutter .cm-gutterElement": { width: "16px", cursor: "pointer" },
    ".cm-foldGutter .cm-gutterElement span": { display: "grid", height: "100%", padding: "0", placeItems: "center" },
    // as in VS Code, the arrow of an open group shows only while the pointer is near
    ".cm-foldGutter .cm-openGroup": { opacity: "0", transition: "opacity 150ms" },
    ".cm-gutters:hover .cm-openGroup": { opacity: "1" },
    ".cm-foldGutter .cm-closedGroup svg": { transform: "rotate(-90deg)" },
    ".cm-foldPlaceholder": {
        margin: "0 2px",
        padding: "0 4px",
        border: "none",
        borderRadius: "4px",
        backgroundColor: "var(--color-accent)",
        color: "var(--color-muted-foreground)",
    },
    ".cm-foldPlaceholder:hover": { color: "var(--color-foreground)" },
});

const FOLDS: Extension = [foldGutter({ markerDOM: buildArrow }), codeFolding({ placeholderText: "..." })];
const folds = new Compartment();

/** Groups and lists that collapse to one line, with arrows beside the line numbers. */
export const folding: Extension = [
    foldables,
    foldService.of(findGroupOnLine),
    folds.of(FOLDS),
    EditorState.phrases.of({ unfold: "Expand", "folded code": "Collapsed" }),
    keymap.of([
        { key: "Ctrl-Shift-[", mac: "Cmd-Alt-[", run: collapseAtCursor },
        { key: "Ctrl-Shift-]", mac: "Cmd-Alt-]", run: unfoldCode },
    ]),
    LOOK,
];

/**
 * Groups and lists that take more than one line.
 *
 * @param text - Text of the editor.
 * @param fileText - The same text, with the line endings of the file.
 * @param ranges - Ranges of all values in the file, in file order.
 * @returns Groups and lists in file order, by their places in the editor.
 */
export function findFoldableGroups(text: Text, fileText: string, ranges: readonly ValueRange[]): FoldableGroup[] {
    const findOffset = buildEditorOffsetFinder(fileText);
    const groups: FoldableGroup[] = [];
    for (const { valueId, valueFrom, to } of ranges) {
        if (!"{[".includes(fileText[valueFrom])) {
            continue;
        }
        const group = { valueId, from: findOffset(valueFrom) + 1, to: findOffset(to - 1) };
        if (text.lineAt(group.from).to < group.to) {
            groups.push(group);
        }
    }
    return groups;
}

/**
 * Tell the editor what can be collapsed now, and collapse what should be.
 *
 * @param editor - Editor to change.
 * @param groups - Groups and lists on several lines, in file order.
 * @param foldedIds - Ids of those to collapse. One around the cursor stays open while the user is in the text.
 */
export function showFoldableGroups(
    editor: EditorView,
    groups: readonly FoldableGroup[],
    foldedIds: ReadonlySet<number>,
): void {
    editor.dispatch({
        effects: setFoldables.of(
            RangeSet.of(groups.map(({ valueId, from, to }) => new FoldableId(valueId).range(from, to))),
        ),
    });
    if (foldedIds.size === 0) {
        return;
    }
    const groupsByStart = new Map(groups.map((group) => [group.from, group]));
    const keptIds = new Set<number>();
    const effects: StateEffect<unknown>[] = [];
    for (const cursor = foldedRanges(editor.state).iter(); cursor.value !== null; cursor.next()) {
        const { from, to } = cursor;
        const group = groupsByStart.get(from);
        if (group?.to === to) {
            keptIds.add(group.valueId);
        } else {
            effects.push(unfoldEffect.of({ from, to })); // the rest of one whose text was replaced
        }
    }
    const { head } = editor.state.selection.main;
    const newGroups = groups.filter(({ valueId, from, to }) => {
        const holdsCursor = editor.hasFocus && from < head && head < to;
        return foldedIds.has(valueId) && !keptIds.has(valueId) && !holdsCursor;
    });
    for (const { from, to } of newGroups) {
        effects.push(foldEffect.of({ from, to }));
    }
    if (effects.length > 0) {
        editor.dispatch({ effects });
    }
}

/**
 * Groups and lists that are collapsed.
 *
 * @param state - State of the editor.
 * @returns Ids of their values.
 */
export function readFoldedIds(state: EditorState): Set<number> {
    const ids = new Set<number>();
    const foldable = state.field(foldables).iter();
    const folded = foldedRanges(state).iter();
    let last: { readonly to: number; readonly valueId: number } | null = null; // that starts at or before the fold
    while (folded.value !== null) {
        while (foldable.value !== null && foldable.from <= folded.from) {
            last = { to: foldable.to, valueId: foldable.value.valueId };
            foldable.next();
        }
        if (last !== null && last.to >= folded.to) {
            ids.add(last.valueId);
        }
        folded.next();
    }
    return ids;
}

/**
 * Collapse every group and list inside the root, also those inside others. The root stays open, so its keys show.
 *
 * @param editor - Editor to change.
 */
export function collapseAll(editor: EditorView): void {
    const groups = editor.state.field(foldables).iter();
    const root = { from: groups.from, to: groups.to };
    const effects: StateEffect<unknown>[] = [];
    const { head } = editor.state.selection.main;
    let cursor: number | undefined; // on the line that stays, or else the cursor would be hidden
    while (groups.value !== null) {
        const { from, to } = groups;
        if (from !== root.from) {
            effects.push(foldEffect.of({ from, to }));
            if (cursor === undefined && from < head && head <= to) {
                cursor = from;
            }
        }
        groups.next();
    }
    if (effects.length > 0) {
        editor.dispatch({ effects, selection: cursor === undefined ? undefined : { anchor: cursor } });
    }
}

/**
 * Open every group and list.
 *
 * @param editor - Editor to change.
 */
export function expandAll(editor: EditorView): void {
    // new folds start empty. Opening tens of thousands one by one takes most of a second
    editor.dispatch({ effects: folds.reconfigure([]) });
    editor.dispatch({ effects: folds.reconfigure(FOLDS) });
}

/**
 * What opens the collapsed groups and lists around a place.
 *
 * @param state - State of the editor.
 * @param offset - Offset of the place.
 * @returns Effects for a transaction, none when the place is not hidden.
 */
export function buildUnfoldEffects(state: EditorState, offset: number): StateEffect<unknown>[] {
    const effects: StateEffect<unknown>[] = [];
    foldedRanges(state).between(offset, offset, (from, to) => {
        if (from < offset && offset < to) {
            effects.push(unfoldEffect.of({ from, to }));
        }
    });
    return effects;
}

// the outermost one that opens on the line and goes on below it
function findGroupOnLine(state: EditorState, lineFrom: number, lineTo: number): { from: number; to: number } | null {
    let found: { from: number; to: number } | null = null;
    state.field(foldables).between(lineFrom, lineTo, (from, to) => {
        if (from >= lineFrom && to > lineTo && (found === null || from < found.from)) {
            found = { from, to };
        }
    });
    return found;
}

// the group that opens on the line of the cursor, or else the innermost one around it
function collapseAtCursor(editor: EditorView): boolean {
    const { state } = editor;
    const line = editor.lineBlockAt(state.selection.main.head);
    let group = isFoldedBetween(state, line.from, line.to) ? null : findGroupOnLine(state, line.from, line.to);
    if (group === null) {
        state.field(foldables).between(line.from, line.from, (from, to) => {
            if (from < line.from && (group === null || from > group.from)) {
                group = { from, to };
            }
        });
    }
    if (group === null) {
        return false;
    }
    editor.dispatch({ effects: foldEffect.of(group), selection: { anchor: group.from }, scrollIntoView: true });
    return true;
}

function isFoldedBetween(state: EditorState, start: number, end: number): boolean {
    let isFolded = false;
    foldedRanges(state).between(start, end, () => {
        isFolded = true;
        return false;
    });
    return isFolded;
}

let arrow: Node | undefined;

// one drawing for all lines, as each of them needs a copy
function buildArrow(isOpen: boolean): HTMLElement {
    if (arrow === undefined) {
        const template = document.createElement("div");
        mount(ArrowIcon, { target: template, props: { size: 14 } });
        arrow = template.querySelector("svg") ?? template;
    }
    const marker = document.createElement("span");
    marker.className = isOpen ? "cm-openGroup" : "cm-closedGroup";
    marker.append(arrow.cloneNode(true));
    return marker;
}
