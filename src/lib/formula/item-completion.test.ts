import { expect, test } from "vitest";
import { namePath } from "./field-path";
import { findItemCompletion } from "./item-completion";

// `|` is the caret. Gives the list, all between the brackets, the part to replace, the typed text, and the key
function complete(marked: string): readonly (string | undefined)[] | null {
    const caret = marked.indexOf("|");
    const text = marked.replace("|", "");
    const completion = findItemCompletion(text, caret);
    if (completion === null) {
        return null;
    }
    const { listPath, itemStart, itemEnd, start, end, query, key } = completion;
    return [namePath(listPath), text.slice(itemStart, itemEnd), text.slice(start, end), query, key];
}

test.each([
    ["lines[|]", "lines", "", "", "", undefined],
    ["2 * lines[cof|].price", "lines", "cof", "cof", "cof", undefined],
    ["lines[1|]", "lines", "1", "1", "1", undefined],
    ["lines[oat mi|]", "lines", "oat mi", "oat mi", "oat mi", undefined],
    ["lines[| * 2 + price", "lines", "", "", "", undefined],
    ["lines[name: |]", "lines", "name: ", "", "", "name"],
    ['lines[name: "Te|a"].price', "lines", 'name: "Tea"', '"Tea"', "Te", "name"],
    ['lines[name: "Tea"|].price', "lines", 'name: "Tea"', '"Tea"', "Tea", "name"],
    ["lines[name: dr|, size: 2]", "lines", "name: dr, size: 2", "dr", "dr", "name"],
    ['lines[name: "a, b", si|]', "lines", 'name: "a, b", si', "si", "si", undefined],
    ["orders[0].lines[|]", "orders[0].lines", "", "", "", undefined],
    ["lines[name: drinks[|].name]", "drinks", "", "", "", undefined],
    ["lines[name: drinks[0].na|]", "lines", "name: drinks[0].na", "drinks[0].na", "drinks[0].na", "name"],
    ["sum(lines[|", "lines", "", "", "", undefined],
])("completes an item in %s", (marked, ...expected) => {
    expect(complete(marked)).toEqual(expected);
});

test("completes no item outside brackets and without a list", () => {
    for (const marked of [
        "|",
        "lines|[0]",
        "lines[0]|",
        "lines[0].|",
        "[|",
        "sqrt(2)[|]",
        "sum(|",
        "lines[0] + sum(|)",
    ]) {
        expect(complete(marked)).toBeNull();
    }
});

test("knows the fields before the last comma", () => {
    const text = 'lines[name: "Tea", size: paint, ';
    expect(findItemCompletion(text, text.length)?.conditions).toEqual([
        { key: "name", value: { kind: "text", text: "Tea" } },
        { key: "size", value: { kind: "field", path: ["paint"] } },
    ]);
});
