const UNDO_STEPS_MAX = 200;

/** Current state of a document, with the states before it and the undone ones. */
export interface History<State> {
    readonly past: readonly State[]; // oldest first
    readonly present: State;
    readonly future: readonly State[]; // next redo first
    readonly visit?: number; // edits with the same visit are one step
}

/** Starts an empty history. */
export function buildHistory<State>(present: State): History<State> {
    return { past: [], present, future: [] };
}

/** Records an edit as one undo step, or as part of the last step when the visit is the same. */
export function recordEdit<State>(history: History<State>, present: State, visit?: number): History<State> {
    if (present === history.present) {
        return history; // nothing changed
    }
    if (visit !== undefined && visit === history.visit) {
        return { ...history, present };
    }
    const past = [...history.past, history.present].slice(-UNDO_STEPS_MAX);
    return { past, present, future: [], visit };
}

/** Goes back one step. */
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

/** Goes forward one undone step. */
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
