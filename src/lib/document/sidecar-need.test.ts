import { expect, test } from "vitest";
import { buildDocument } from "./document";
import { changeSettings, findParent } from "./edits";
import { readJson } from "./json";
import { toggleLock } from "./lock";
import { makeMixedList } from "./shape-home";
import { needsSidecar } from "./sidecar-need";
import type { JsonValue } from "./value";

/** First list with a primitive value or nothing in it, from the root inwards. */
function findInnerList(value: JsonValue): JsonValue {
    const entries = value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
    const inner = entries.find((entry) => entry.value.kind === "object" || entry.value.kind === "list");
    return inner === undefined ? value : findInnerList(inner.value);
}

test.each([
    ['["a", "b"]', true],
    ['{ "menu": { "tags": ["a"] } }', true],
    ['[1, [["a"]]]', true],
    ['["a", 1]', false],
    ["[]", false],
    ["[null]", false],
])("tells whether %s needs a sidecar once its list is mixed", (text, isNeeded) => {
    const document = buildDocument(readJson(text));
    expect(needsSidecar(document)).toBe(false);
    expect(needsSidecar(makeMixedList(document, findInnerList(document.root).id))).toBe(isNeeded);
});

test("needs a sidecar for a lock and for settings, but not for another item type", () => {
    const document = buildDocument(readJson('["a"]'));
    const { root } = document;
    const itemId = root.kind === "list" ? root.items[0].value.id : 0;
    expect(findParent(root, itemId)?.id).toBe(root.id);
    expect(needsSidecar(changeSettings(document, root.id, { itemKind: "text" }))).toBe(false);
    expect(needsSidecar(changeSettings(document, itemId, { textType: "color" }))).toBe(true);
    expect(needsSidecar(toggleLock(document))).toBe(true);
});
