import { expect, test } from "vitest";
import { namePath } from "../formula/field-path";
import { readJson } from "./json";
import { listItems } from "./listed-items";

function readList(json: string): ReturnType<typeof listItems> {
    const { root } = readJson(json);
    if (root.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    return listItems(root);
}

function nameItems(json: string): readonly string[] {
    return readList(json).map(({ step }) => namePath([step]));
}

test("finds an item by as many of its first texts as it takes", () => {
    const json = '[{"name": "Coffee", "size": "M"}, {"name": "Tea", "size": "S"}, {"name": "Tea", "size": "L"}]';
    expect(nameItems(json)).toEqual(['[name: "Coffee"]', '[name: "Tea", size: "S"]', '[name: "Tea", size: "L"]']);
});

test("finds an item by its index when the texts do not tell all items apart", () => {
    expect(nameItems('[{"status": "paid"}, {"status": "open"}, {"status": "paid"}]')).toEqual(["[0]", "[1]", "[2]"]);
    expect(nameItems('[{"width": 1}, {"width": 2}]')).toEqual(["[0]", "[1]"]);
    expect(nameItems('["a", 2, null, [3]]')).toEqual(["[0]", "[1]", "[2]", "[3]"]);
});

test("finds only the new item without a name by its index", () => {
    expect(nameItems('[{"name": "Tea"}, {"name": ""}, {"name": "Coffee"}]')).toEqual([
        '[name: "Tea"]',
        "[1]",
        '[name: "Coffee"]',
    ]);
});

test("takes an ID and a description only when nothing else tells the items apart", () => {
    const ids = ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70", "1b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70"];
    expect(nameItems(`[{"id": "${ids[0]}", "name": "Tea"}, {"id": "${ids[1]}", "name": "Coffee"}]`)).toEqual([
        '[name: "Tea"]',
        '[name: "Coffee"]',
    ]);
    expect(nameItems(`[{"id": "${ids[0]}"}, {"id": "${ids[1]}"}]`)).toEqual(ids.map((id) => `[id: "${id}"]`));
    expect(nameItems(`[{"note": "${"a".repeat(61)}"}, {"note": "b\\nc"}]`)).toEqual(["[0]", "[1]"]);
});

test("gives the index and the values to search in", () => {
    expect(readList('[{"name": "Tea", "price": 3.50, "isHot": true, "tags": ["x"]}, 7]')).toMatchObject([
        { searchText: "0 tea 3.50 true" },
        { searchText: "1 7" },
    ]);
});

test("lists 20,000 items once", () => {
    const { root } = readJson(`[${Array.from({ length: 20_000 }, (_, i) => `{"name": "n${i}"}`).join(",")}]`);
    if (root.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    expect(listItems(root)).toHaveLength(20_000);
    expect(listItems(root)).toBe(listItems(root));
});
