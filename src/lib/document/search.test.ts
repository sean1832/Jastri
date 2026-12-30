import { expect, test } from "vitest";
import { readJson } from "./json";
import { findSearchResults } from "./search";
import type { Entry, JsonValue } from "./value";

// path of each result, such as "menu > 0 > name"
function findPaths(json: string, text: string, isCaseSensitive = false): string[] {
    const { root } = readJson(json);
    return findSearchResults(root, { text, isCaseSensitive }).map(({ containerIds, valueId }) => {
        const steps: string[] = [];
        let value: JsonValue = root;
        // slice drops the root, which has no step of its own
        for (const id of [...containerIds, valueId].slice(1)) {
            const entries: readonly Entry[] =
                value.kind === "group" ? value.fields : value.kind === "list" ? value.items : [];
            const index = entries.findIndex((entry) => entry.value.id === id);
            const entry = entries[index];
            steps.push("key" in entry ? entry.key : String(index));
            value = entry.value;
        }
        return steps.join(" > ");
    });
}

test("finds keys and values at any depth, in file order", () => {
    const json = '{ "soup": 1, "menu": [{ "name": "Pea soup" }, "soup"], "last": { "soups": {} } }';
    expect(findPaths(json, "soup")).toEqual(["soup", "menu > 0 > name", "menu > 1", "last > soups"]);
});

test("counts a field once when its key and value both contain the text", () => {
    expect(findPaths('{ "port": "port 80" }', "port")).toEqual(["port"]);
});

test("ignores case unless asked not to", () => {
    const json = '{ "Port": 1, "port": 2 }';
    expect(findPaths(json, "PORT")).toEqual(["Port", "port"]);
    expect(findPaths(json, "Port", true)).toEqual(["Port"]);
});

test("finds numbers as written, booleans, and null", () => {
    const json = '{ "a": 1.0, "b": true, "c": null, "d": 1 }';
    expect(findPaths(json, "1.0")).toEqual(["a"]); // not d, which is written as 1
    expect(findPaths(json, "true")).toEqual(["b"]);
    expect(findPaths(json, "null")).toEqual(["c"]);
});

test("finds a text by its characters, not by its escapes", () => {
    expect(findPaths('{ "a": "caf\\u00e9" }', "caf\u00e9")).toEqual(["a"]);
});

test("finds a root that is a primitive value", () => {
    const { root } = readJson('"soup"');
    const results = findSearchResults(root, { text: "soup", isCaseSensitive: false });
    expect(results).toEqual([{ valueId: root.id, containerIds: [] }]);
});

test("finds nothing for an empty text", () => {
    expect(findPaths('{ "a": "" }', "")).toEqual([]);
});
