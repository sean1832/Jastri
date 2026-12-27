const UNDO_STEPS_MAX = 200;

/** Current state of a document, with the states before it and the undone ones. */
export interface History<State> {
    readonly past: readonly State[]; // oldest first
    readonly present: State;
    readonly future: readonly State[]; // next redo first
    readonly visit?: number; // edits with the same visit are one step
}

/**
 * History with nothing to undo.
 *
 * @param present - State to start from.
 * @returns New history.
 */
export function buildHistory<State>(present: State): History<State> {
    return { past: [], present, future: [] };
}

/**
 * History with an edit added, as a new step or as part of the last one.
 *
 * @param history - History before the edit.
 * @param present - State after the edit.
 * @param visit - Id of the visit. Edits in a row with the same id are one step. Without it, every edit is a step.
 * @returns New history, or the same history when the state did not change.
 */
export function recordEdit<State>(history: History<State>, present: State, visit?: number): History<State> {
    if (present === history.present) {
        return history; // nothing changed
    }
    if (visit !== undefined && visit === history.visit) {
        if (present === history.past.at(-1)) {
            return { past: history.past.slice(0, -1), present, future: [] }; // back at the start, no step left
        }
        return { ...history, present };
    }
    const past = [...history.past, history.present].slice(-UNDO_STEPS_MAX);
    return { past, present, future: [], visit };
}

/**
 * History one step back.
 *
 * @param history - Current history.
 * @returns New history, or the same history when there is nothing to undo.
 */
export function undo<State>(history: History<State>): History<State> {
    const previous = history.past.at(-1);
    if (previous === undefined) {
        return history;
    }
    return {
        past: history.past.slice(0, -1),
        present: previous,
        future: [history.present, ...history.future],
    };
}

/**
 * History one undone step forward.
 *
 * @param history - Current history.
 * @returns New history, or the same history when there is nothing to redo.
 */
export function redo<State>(history: History<State>): History<State> {
    const next = history.future.at(0);
    if (next === undefined) {
        return history;
    }
    return {
        past: [...history.past, history.present],
        present: next,
        future: history.future.slice(1),
    };
}
