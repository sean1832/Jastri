import { expect, test } from "vitest";
import { readJson } from "./json";
import { findNextResult, findSearchResults, isValueFound, splitKey } from "./search";
import type { SearchDirection, SearchQuery, SearchScope } from "./search";
import type { Entry, JsonValue } from "./value";

const ANY_MATCH = { isCaseSensitive: false, isWholeWord: false, scope: "all" } as const;

// path of each result, such as "menu > 0 > name"
function findPaths(json: string, text: string, options: Partial<SearchQuery> = {}): string[] {
    const { root } = readJson(json);
    return findSearchResults(root, { ...ANY_MATCH, text, ...options }).map(({ containerIds, valueId }) => {
        const steps: string[] = [];
        let value: JsonValue = root;
        // slice drops the root, which has no step of its own
        for (const id of [...containerIds, valueId].slice(1)) {
            const entries: readonly Entry[] =
                value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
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
    expect(findPaths(json, "Port", { isCaseSensitive: true })).toEqual(["Port"]);
});

test("finds only keys or only values when asked to", () => {
    const json = '{ "port": 80, "note": "port", "list": ["port"], "ports": { "a": 1 } }';
    expect(findPaths(json, "port", { scope: "keys" })).toEqual(["port", "ports"]);
    expect(findPaths(json, "port", { scope: "values" })).toEqual(["note", "list > 0"]);
    expect(findPaths('"port"', "port", { scope: "keys" })).toEqual([]);
});

test("finds only whole words when asked to", () => {
    const json = '{ "port": 1, "ports": 2, "a": "Port 80", "b": "support", "c": "import, port" }';
    expect(findPaths(json, "port", { isWholeWord: true })).toEqual(["port", "a", "c"]);
    expect(findPaths(json, "port", { isWholeWord: true, isCaseSensitive: true })).toEqual(["port", "c"]);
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
    const results = findSearchResults(root, { ...ANY_MATCH, text: "soup" });
    expect(results).toEqual([{ valueId: root.id, containerIds: [] }]);
});

test("finds nothing for an empty text", () => {
    expect(findPaths('{ "a": "" }', "")).toEqual([]);
});

// key of the result after or before a field of the root, or of the object in it
function findNextKey(startKey: string | null, direction: SearchDirection, text = "soup"): string | undefined {
    const { root } = readJson('{ "a": 1, "soup": 2, "b": { "soups": 3, "c": 4 }, "last soup": 5, "d": 6 }');
    if (root.kind !== "object" || root.fields[2].value.kind !== "object") {
        throw new Error("The root must hold an object.");
    }
    const fields = [...root.fields, ...root.fields[2].value.fields];
    const startId = fields.find(({ key }) => key === startKey)?.value.id ?? null;
    const results = findSearchResults(root, { ...ANY_MATCH, text });
    const next = findNextResult(root, results, startId, direction);
    return fields.find(({ value }) => value.id === next?.valueId)?.key;
}

test("goes from one result to the next, and around at the end", () => {
    expect(findNextKey("soup", "next")).toBe("soups");
    expect(findNextKey("soups", "next")).toBe("last soup");
    expect(findNextKey("last soup", "next")).toBe("soup");
    expect(findNextKey("soups", "previous")).toBe("soup");
    expect(findNextKey("soup", "previous")).toBe("last soup");
});

test("starts at the selected row when that is no result", () => {
    expect(findNextKey("b", "next")).toBe("soups");
    expect(findNextKey("c", "next")).toBe("last soup");
    expect(findNextKey("c", "previous")).toBe("soups");
    expect(findNextKey("d", "next")).toBe("soup");
});

test("starts at the edge of the file without a selected row", () => {
    expect(findNextKey(null, "next")).toBe("soup");
    expect(findNextKey(null, "previous")).toBe("last soup");
});

test("goes nowhere without results", () => {
    expect(findNextKey("b", "next", "stew")).toBeUndefined();
    expect(findNextKey("b", "previous", "stew")).toBeUndefined();
});

// marked parts in brackets
function markText(text: string, searched: string, options: Partial<SearchQuery> = {}): string {
    const parts = splitKey(text, { ...ANY_MATCH, text: searched, ...options });
    return parts.map((part) => (part.isMarked ? `[${part.text}]` : part.text)).join("");
}

test("marks every place that has the searched text", () => {
    expect(markText("support_port", "port")).toBe("sup[port]_[port]");
    expect(markText("Port", "port")).toBe("[Port]");
    expect(markText("Port port", "port", { isCaseSensitive: true })).toBe("Port [port]");
    expect(markText("aaa", "aa")).toBe("[aa]a");
    expect(markText("name", "port")).toBe("name");
});

test("marks only whole words when asked to", () => {
    const options = { isWholeWord: true };
    expect(markText("ports port-port port", "port", options)).toBe("ports [port]-[port] [port]");
    expect(markText("support_port port2", "port", options)).toBe("support_port port2"); // one word each
    expect(markText("caf\u00e9 caf", "caf", options)).toBe("caf\u00e9 [caf]");
    expect(markText("a big port", "big port", options)).toBe("a [big port]");
    expect(markText("80%", "%", options)).toBe("80[%]"); // no word to be part of
});

test("marks the right place after a letter whose lowercase is longer", () => {
    expect(markText("\u0130zmir port", "port")).toBe("\u0130zmir [port]");
    expect(markText("\u0130zmir", "izmir")).toBe("[\u0130zmir]");
});

test("marks no key when only values are searched", () => {
    expect(markText("port", "port", { scope: "keys" })).toBe("[port]");
    expect(markText("port", "port", { scope: "values" })).toBe("port");
});

test("marks nothing without a search", () => {
    expect(splitKey("port", null)).toEqual([{ text: "port", isMarked: false }]);
    expect(markText("port", "")).toBe("port");
});

test("tells a value that has the text from one whose key has it", () => {
    const { root } = readJson('{ "port": 80, "name": "Port" }');
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const findKeys = (scope: SearchScope): string[] => {
        const query = { ...ANY_MATCH, text: "port", scope };
        const found = root.fields.filter(({ value }) => {
            return value.kind !== "object" && value.kind !== "list" && isValueFound(value, query);
        });
        return found.map(({ key }) => key);
    };
    expect(findKeys("all")).toEqual(["name"]);
    expect(findKeys("keys")).toEqual([]);
});
