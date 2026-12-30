import { isPrimitive } from "./value";
import type { Entry, JsonValue, PrimitiveValue } from "./value";

/** What the user searches for. */
export interface SearchQuery {
    /** Text to look for, spaces included. Empty finds nothing. */
    readonly text: string;
    /** Whether `Port` and `port` differ. */
    readonly isCaseSensitive: boolean;
}

/** A field or item whose key or primitive value contains the searched text. */
export interface SearchResult {
    /** Id of the value. */
    readonly valueId: number;
    /** Ids of the groups and lists around it, the root first. Empty for the root itself. */
    readonly containerIds: readonly number[];
}

/**
 * Every field and item that contains a text.
 *
 * @param root - Data of a file, or the values of a template.
 * @param query - Text to look for.
 * @returns Results in file order. A field whose key and value both contain the text is one result.
 */
export function findSearchResults(root: JsonValue, query: SearchQuery): SearchResult[] {
    if (query.text === "") {
        return []; // every text contains an empty one
    }
    const contains = buildTextTest(query);
    const results: SearchResult[] = [];
    // a file might hold a single value, which is in no group or list
    if (isPrimitive(root) && contains(writePrimitive(root))) {
        results.push({ valueId: root.id, containerIds: [] });
    }
    addResults(root, contains, [], results);
    return results;
}

function addResults(
    container: JsonValue,
    contains: (text: string) => boolean,
    outerIds: readonly number[],
    results: SearchResult[],
): void {
    if (isPrimitive(container)) {
        return;
    }
    const containerIds = [...outerIds, container.id]; // one array for all entries, not one each
    const entries: readonly Entry[] = container.kind === "group" ? container.fields : container.items;
    for (const entry of entries) {
        const { value } = entry;
        const isInKey = "key" in entry && contains(entry.key); // items have no key
        const isInValue = isPrimitive(value) && contains(writePrimitive(value));
        if (isInKey || isInValue) {
            results.push({ valueId: value.id, containerIds });
        }
        addResults(value, contains, containerIds, results); // after the push, which keeps file order
    }
}

function buildTextTest({ text, isCaseSensitive }: SearchQuery): (text: string) => boolean {
    if (isCaseSensitive) {
        return (other) => other.includes(text);
    }
    const lowerText = text.toLowerCase(); // once, not for every value
    return (other) => other.toLowerCase().includes(lowerText);
}

// as the file has it, but without quotes and escapes
function writePrimitive(value: PrimitiveValue): string {
    switch (value.kind) {
        case "text":
        case "number":
            return value.text; // a number is held as written, so 1.0 stays 1.0
        case "boolean":
            return String(value.isTrue);
        case "null":
            return "null";
        default:
            return value satisfies never; // fails to compile when a kind is added
    }
}
