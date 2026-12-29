import { expect, test } from "vitest";
import { findRowCommand } from "./row-shortcuts";
import type { RowKeyPress } from "./row-shortcuts";

const plainPress: RowKeyPress = { key: "F2", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };

test("finds the command of each shortcut", () => {
    expect(findRowCommand(plainPress)).toBe("rename");
    expect(findRowCommand({ ...plainPress, key: "C", ctrlKey: true, shiftKey: true })).toBe("copyValue");
    expect(findRowCommand({ ...plainPress, key: ".", ctrlKey: true })).toBe("openMenu");
    expect(findRowCommand({ ...plainPress, key: ".", metaKey: true })).toBe("openMenu");
    expect(findRowCommand({ ...plainPress, key: "ArrowUp", altKey: true })).toBe("moveUp");
    expect(findRowCommand({ ...plainPress, key: "ArrowDown", altKey: true })).toBe("moveDown");
});

test("leaves typing and other shortcuts alone", () => {
    expect(findRowCommand({ ...plainPress, key: "." })).toBeNull();
    expect(findRowCommand({ ...plainPress, key: "c", ctrlKey: true })).toBeNull();
    expect(findRowCommand({ ...plainPress, key: "C", shiftKey: true })).toBeNull();
    expect(findRowCommand({ ...plainPress, key: "ArrowUp" })).toBeNull();
    expect(findRowCommand({ ...plainPress, key: "ArrowUp", altKey: true, ctrlKey: true })).toBeNull();
});
