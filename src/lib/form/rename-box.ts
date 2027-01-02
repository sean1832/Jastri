import { StateEffect, StateField } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, showTooltip } from "@codemirror/view";
import type { Tooltip, TooltipView } from "@codemirror/view";
import { findCommand } from "../controls/shortcuts";
import type { NamedField } from "../document/named-field";
import { findFieldAt } from "../formula/completion";
import type { FieldPath } from "../formula/field-path";
import { findTakenNameProblem } from "./field-name";

/** What a rename box asks for, and whom it tells. */
export interface RenameBoxOptions {
    /** Gives the key of the field with the formula, for `self`. */
    readonly readOwnKey: () => string;
    /** Finds the field that a path of the formula leads to. Undefined when there is nothing to rename. */
    readonly findNamedField: (path: FieldPath) => NamedField | undefined;
    /** Receives the field and its new key, which is free. */
    readonly onRename: (field: NamedField, newKey: string) => void;
}

/** Name in the formula that the box is for. */
interface RenamePlace {
    /** Offset in the formula. */
    readonly start: number;
    readonly path: FieldPath;
    readonly field: NamedField;
}

const KEY_LENGTH_MIN = 20; // characters, room for a longer name than the old one
const KEY_LENGTH_MAX = 32;

const setPlace = StateEffect.define<RenamePlace | null>();

const LOOK = EditorView.theme({
    ".cm-renameBox": { outline: "1px solid var(--color-ring)", outlineOffset: "-1px" }, // as a box with the focus
    ".cm-renameBox > input": {
        display: "block",
        boxSizing: "border-box",
        height: "28px",
        maxWidth: "min(320px, 90vw)",
        padding: "0 7px",
        border: "none",
        outline: "none",
        backgroundColor: "var(--color-box)",
        color: "var(--color-foreground)",
        fontFamily: "var(--font-mono)",
        fontSize: "inherit",
    },
    ".cm-renameBox > p": {
        boxSizing: "border-box",
        width: "0", // a long message takes more lines, not a wider box
        minWidth: "100%",
        margin: "0",
        padding: "4px 8px",
        borderTop: "1px solid var(--color-border)",
        color: "var(--color-muted-foreground)",
        fontSize: "var(--text-xs)",
    },
    ".cm-renameBox > input[aria-invalid=true] + p": { color: "var(--color-destructive)" },
});

/**
 * Box that renames the field at the cursor. F2 opens it, Enter renames, and Escape closes it.
 *
 * @param options - What it asks for, and whom it tells.
 * @returns Extension of the formula editor.
 */
export function offerRename(options: RenameBoxOptions): Extension {
    const shownPlace = StateField.define<RenamePlace | null>({
        create: () => null,
        update(place, { docChanged, effects }) {
            const effect = effects.find((other) => other.is(setPlace));
            if (effect !== undefined) {
                return effect.value;
            }
            return docChanged ? null : place; // the name may have moved
        },
        provide: (field) => showTooltip.from(field, (place) => place && buildRenameBox(place, options)),
    });

    function open({ state, dispatch }: EditorView): boolean {
        const { from } = state.selection.main;
        const place = findFieldAt(state.doc.toString(), from, options.readOwnKey());
        const field = place && options.findNamedField(place.path);
        if (place !== undefined && field !== undefined) {
            dispatch({ effects: setPlace.of({ start: place.start, path: place.path, field }) });
        }
        return true;
    }

    return [shownPlace, LOOK, keymap.of([{ key: "F2", run: open }])];
}

function buildRenameBox(place: RenamePlace, options: RenameBoxOptions): Tooltip {
    return { pos: place.start, above: false, create: (view) => buildRenameView(view, place, options) };
}

function buildRenameView(view: EditorView, { path, field }: RenamePlace, options: RenameBoxOptions): TooltipView {
    const input = document.createElement("input");
    input.value = field.key;
    input.size = Math.min(Math.max(field.key.length, KEY_LENGTH_MIN), KEY_LENGTH_MAX);
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", `Name of ${field.key}`);
    input.setAttribute("aria-describedby", "rename-note");
    const note = document.createElement("p");
    note.id = "rename-note";
    note.setAttribute("role", "status");
    const dom = document.createElement("div");
    dom.className = "cm-renameBox";
    dom.append(input, note);

    function showNote(): void {
        const problem = findTakenNameProblem(input.value.trim(), field.takenKeys);
        const count = field.valueIds.size;
        note.textContent = problem ?? (count === 1 ? "" : `Renames ${count} fields.`);
        note.hidden = note.textContent === "";
        input.setAttribute("aria-invalid", String(problem !== null));
    }

    function close(): void {
        view.focus(); // first, or the formula box sees that the focus left it
        view.dispatch({ effects: setPlace.of(null) });
    }

    function rename(): void {
        const newKey = input.value.trim();
        const current = options.findNamedField(path); // the file may have changed on disk
        if (current !== undefined && findTakenNameProblem(newKey, current.takenKeys) !== null) {
            return;
        }
        close();
        if (current !== undefined && current.key !== newKey) {
            options.onRename(current, newKey);
        }
    }

    function runKey(event: KeyboardEvent): void {
        const command = findCommand("file", event);
        if (command === "undo" || command === "redo") {
            event.stopPropagation(); // the typed name is not in the document
            return;
        }
        if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) {
            return;
        }
        event.preventDefault();
        event.stopPropagation(); // Escape leaves the side panel
        if (event.key === "Enter") {
            rename();
        } else {
            close();
        }
    }

    // later, as the input also loses the focus while the editor takes it away
    function closeLater(): void {
        queueMicrotask(() => {
            const root = dom.getRootNode();
            const isWindowLeft = root instanceof ShadowRoot && root.activeElement === input;
            if (dom.isConnected && !isWindowLeft) {
                view.dispatch({ effects: setPlace.of(null) });
            }
        });
    }

    input.addEventListener("input", showNote);
    input.addEventListener("keydown", runKey);
    input.addEventListener("blur", closeLater);
    dom.addEventListener("mousedown", (event) => {
        if (event.target !== input) {
            event.preventDefault(); // the focus stays in the input
        }
    });
    showNote();
    return {
        dom,
        mount() {
            input.focus({ preventScroll: true });
            input.select();
        },
    };
}
