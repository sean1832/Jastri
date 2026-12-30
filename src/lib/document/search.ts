import { isPrimitive } from "./value";
import type { Entry, JsonValue, PrimitiveValue } from "./value";

/** Parts of a row to search. */
export type SearchScope = "all" | "keys" | "values";

/** What the user searches for. */
export interface SearchQuery {
    /** Text to look for, spaces included. Empty finds nothing. */
    readonly text: string;
    /** Whether `Port` and `port` differ. */
    readonly isCaseSensitive: boolean;
    /** Whether `port` is left out of `ports`. */
    readonly isWholeWord: boolean;
    /** Items have no key, so `keys` never finds one. */
    readonly scope: SearchScope;
}

/** A field or item whose key or primitive value contains the searched text, in the parts that were searched. */
export interface SearchResult {
    /** Id of the value. */
    readonly valueId: number;
    /** Ids of the objects and lists around it, the root first. Empty for the root itself. */
    readonly containerIds: readonly number[];
}

/** Part of a text that holds the searched text, or that lies beside it. */
export interface TextPart {
    readonly text: string;
    readonly isMarked: boolean;
}

/** Way from one search result to another. */
export type SearchDirection = "next" | "previous";

// tests of one search, built once for all rows
interface RowTests {
    readonly hasInKey: (key: string) => boolean;
    readonly hasInValue: (value: PrimitiveValue) => boolean;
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
    const tests = buildRowTests(query);
    const results: SearchResult[] = [];
    // a file might hold a single value, which is in no object or list
    if (isPrimitive(root) && tests.hasInValue(root)) {
        results.push({ valueId: root.id, containerIds: [] });
    }
    addResults(root, tests, [], results);
    return results;
}

/**
 * Search result to go to. After the last one comes the first.
 *
 * @param root - Value that was searched.
 * @param results - Results in file order.
 * @param startId - Id of the value to start from, which may be no result. Null to start at the edge of the file.
 * @param direction - Way to go.
 * @returns Result, undefined when there are none.
 */
export function findNextResult(
    root: JsonValue,
    results: readonly SearchResult[],
    startId: number | null,
    direction: SearchDirection,
): SearchResult | undefined {
    const countBefore = startId === null ? 0 : countResultsBefore(root, results, startId);
    if (direction === "previous") {
        return results.at(countBefore - 1); // -1 is the last one
    }
    const isAtResult = results.at(countBefore)?.valueId === startId;
    const nextIndex = isAtResult ? countBefore + 1 : countBefore;
    return results.at(nextIndex % results.length); // NaN without results, which `at` takes as 0
}

/**
 * Whether a primitive value contains the searched text. Never when only keys are searched.
 *
 * @param value - Value to look at.
 * @param query - Text to look for. Null finds nothing.
 * @returns True for a value that is a search result by itself, not by its key.
 */
export function isValueFound(value: PrimitiveValue, query: SearchQuery | null): boolean {
    return query !== null && query.text !== "" && buildRowTests(query).hasInValue(value);
}

/**
 * Key cut around every place that has the searched text.
 *
 * @param key - Key to cut.
 * @param query - Text to look for. Null marks nothing, and neither does a search of values only.
 * @returns Parts in order. Together they are the key.
 */
export function splitKey(key: string, query: SearchQuery | null): TextPart[] {
    if (query === null || query.scope === "values") {
        return [{ text: key, isMarked: false }];
    }
    return splitText(key, query);
}

/**
 * Text cut around every place that has the searched text, in any scope.
 *
 * @param text - Text to cut, such as a key or a text value.
 * @param query - Text to look for.
 * @returns Parts in order. Together they are the text.
 */
export function splitText(text: string, query: SearchQuery): TextPart[] {
    const parts: TextPart[] = [];
    let end = 0; // of the last part
    for (const start of findTextPlaces(text, query)) {
        if (start > end) {
            parts.push({ text: text.slice(end, start), isMarked: false });
        }
        end = start + query.text.length;
        parts.push({ text: text.slice(start, end), isMarked: true });
    }
    if (end < text.length || text === "") {
        parts.push({ text: text.slice(end), isMarked: false });
    }
    return parts;
}

/**
 * Every place that has the searched text, in any scope. No two of them overlap.
 *
 * @param text - Text to search, such as a key or a whole file.
 * @param query - Text to look for.
 * @returns Offsets where the places start, in order. Each place is as long as the searched text.
 */
export function findTextPlaces(text: string, query: SearchQuery): number[] {
    if (query.text === "") {
        return [];
    }
    const searched = query.isCaseSensitive ? query.text : foldCase(query.text);
    const haystack = query.isCaseSensitive ? text : foldCase(text);
    const places: number[] = [];
    let start = findPlace(haystack, searched, query.isWholeWord, 0);
    while (start !== -1) {
        places.push(start);
        start = findPlace(haystack, searched, query.isWholeWord, start + searched.length);
    }
    return places;
}

// results above a value in the file, 0 when the value is gone
function countResultsBefore(root: JsonValue, results: readonly SearchResult[], id: number): number {
    let count = 0;
    const isIn = (value: JsonValue): boolean => {
        if (value.id === id) {
            return true;
        }
        if (results.at(count)?.valueId === value.id) {
            count += 1;
        }
        if (isPrimitive(value)) {
            return false;
        }
        const entries: readonly Entry[] = value.kind === "object" ? value.fields : value.items;
        return entries.some((entry) => isIn(entry.value));
    };
    return isIn(root) ? count : 0;
}

function addResults(container: JsonValue, tests: RowTests, outerIds: readonly number[], results: SearchResult[]): void {
    if (isPrimitive(container)) {
        return;
    }
    const containerIds = [...outerIds, container.id]; // one array for all entries, not one each
    const entries: readonly Entry[] = container.kind === "object" ? container.fields : container.items;
    for (const entry of entries) {
        const { value } = entry;
        const isInKey = "key" in entry && tests.hasInKey(entry.key); // items have no key
        const isInValue = isPrimitive(value) && tests.hasInValue(value);
        if (isInKey || isInValue) {
            results.push({ valueId: value.id, containerIds });
        }
        addResults(value, tests, containerIds, results); // after the push, which keeps file order
    }
}

function buildRowTests(query: SearchQuery): RowTests {
    const contains = buildTextTest(query);
    return {
        hasInKey: (key) => query.scope !== "values" && contains(key),
        hasInValue: (value) => query.scope !== "keys" && contains(writePrimitive(value)),
    };
}

function buildTextTest({ text, isCaseSensitive, isWholeWord }: SearchQuery): (text: string) => boolean {
    if (isCaseSensitive) {
        return (other) => findPlace(other, text, isWholeWord, 0) !== -1;
    }
    const foldedText = foldCase(text); // once, not for every value
    return (other) => findPlace(foldCase(other), foldedText, isWholeWord, 0) !== -1;
}

// lowercase of the same length, so that places in it fit the text
function foldCase(text: string): string {
    const lowerText = text.toLowerCase();
    if (lowerText.length === text.length) {
        return lowerText;
    }
    // a capital I with a dot becomes two characters, an i and its dot
    return Array.from(text, (character) => character.toLowerCase().slice(0, character.length)).join("");
}

// index of the first place at or after a start, -1 without one
function findPlace(text: string, searched: string, isWholeWord: boolean, startIndex: number): number {
    let index = text.indexOf(searched, startIndex);
    while (isWholeWord && index !== -1 && !isWordAt(text, index, index + searched.length)) {
        index = text.indexOf(searched, index + 1);
    }
    return index;
}

// a word ends where a letter, digit or underscore meets anything else, as in VS Code
function isWordAt(text: string, start: number, end: number): boolean {
    const continuesBefore = isWordCharacter(text.charAt(start - 1)) && isWordCharacter(text.charAt(start));
    const continuesAfter = isWordCharacter(text.charAt(end - 1)) && isWordCharacter(text.charAt(end));
    return !continuesBefore && !continuesAfter;
}

// false for the empty text that `charAt` gives outside a text. Marks are accents on the letter before
function isWordCharacter(character: string): boolean {
    return /[\p{Letter}\p{Mark}\p{Number}_]/u.test(character);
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
