import { expect, test } from "vitest";
import { buildHistory, recordEdit, redo, undo } from "./history";
import type { History } from "./history";

test("undoes and redoes edits one step at a time", () => {
    const edited = recordEdit(recordEdit(buildHistory("a"), "b"), "c");
    const undoneOnce = undo(edited);
    const undoneTwice = undo(undoneOnce);
    expect(undoneOnce.present).toBe("b");
    expect(undoneTwice.present).toBe("a");
    expect(redo(undoneTwice).present).toBe("b");
    expect(redo(redo(undoneTwice)).present).toBe("c");
});

test("undoes every edit of one visit in one step", () => {
    const typed = recordEdit(recordEdit(buildHistory(""), "h", 1), "hi", 1);
    expect(typed.present).toBe("hi");
    expect(undo(typed).present).toBe("");
    expect(redo(undo(typed)).present).toBe("hi");
});

test("leaves no step when a visit goes back to its start", () => {
    const first = recordEdit(buildHistory("a"), "b", 1);
    const back = recordEdit(recordEdit(first, "c", 2), "b", 2);
    expect(back.present).toBe("b");
    expect(undo(back).present).toBe("a");
});

test("keeps edits of different visits as separate steps", () => {
    const edited = recordEdit(recordEdit(buildHistory("a"), "b", 1), "c", 2);
    expect(undo(edited).present).toBe("b");
});

test("starts a new step when a visit goes on after an undo", () => {
    const first = recordEdit(buildHistory("a"), "b", 1);
    const second = recordEdit(first, "c", 2);
    const edited = recordEdit(undo(second), "d", 1);
    expect(undo(edited).present).toBe("b");
});

test("drops the undone steps when a new edit is made", () => {
    const undone = undo(recordEdit(buildHistory("a"), "b"));
    const edited = recordEdit(undone, "c");
    expect(redo(edited)).toBe(edited);
    expect(undo(edited).present).toBe("a");
});

test("returns the same history when there is nothing to do", () => {
    const history = buildHistory("a");
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
    expect(recordEdit(history, "a")).toBe(history);
});

test("keeps the last 200 steps", () => {
    let history: History<number> = buildHistory(0);
    for (let i = 1; i <= 201; i++) {
        history = recordEdit(history, i);
    }
    expect(history.past).toHaveLength(200);
    expect(history.past[0]).toBe(1); // 0 is dropped
});
