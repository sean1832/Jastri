import type { JastriDocument } from "./document";
import { isNumberText } from "./json";
import { buildRenamedSchema } from "./renamed-schema";
import { isEmptySchema } from "./schema";
import { splitText } from "./search";
import type { SearchQuery, SearchResult } from "./search";
import { isPrimitive } from "./value";
import type { Field, JsonValue, ListValue, ObjectValue, PrimitiveValue } from "./value";

/** Document after a replace, and what did not change. */
export interface Replacement {
    /** The same document when nothing changed. */
    readonly document: JastriDocument;
    /** Number of results with a new key, a new value, or both. */
    readonly replacedCount: number;
    /** Number of keys that stayed, since the new one is blank or another field of the object has it. */
    readonly skippedKeyCount: number;
    /** Number of values that stayed, since the new text is no value of the same type. */
    readonly skippedValueCount: number;
}

/** A replace that is under way. */
interface Run {
    readonly query: SearchQuery;
    readonly newText: string;
    readonly resultIds: ReadonlySet<number>;
    /** Objects and lists with a result in them. */
    readonly containerIds: ReadonlySet<number>;
    readonly replacedIds: Set<number>;
    /** New keys, by the id of the value in the field. */
    readonly newKeys: Map<number, string>;
    skippedKeyCount: number;
    skippedValueCount: number;
}

/**
 * Document with the searched text replaced in some search results. Only the matching part of a key or value changes,
 * and the rest of the file keeps its layout. The settings of a renamed field go with it, and so does the field of a
 * template once no copy has the old key.
 *
 * @param document - Document that was searched.
 * @param query - Text to look for. Its scope tells whether keys, values, or both change.
 * @param results - Results to change, one or all of them.
 * @param newText - Text to put in, which may be empty.
 * @returns New document, with the number of results that changed and of those that did not.
 */
export function replaceInResults(
    document: JastriDocument,
    query: SearchQuery,
    results: readonly SearchResult[],
    newText: string,
): Replacement {
    const run: Run = {
        query,
        newText,
        resultIds: new Set(results.map(({ valueId }) => valueId)),
        containerIds: new Set(results.flatMap(({ containerIds }) => containerIds)),
        replacedIds: new Set(),
        newKeys: new Map(),
        skippedKeyCount: 0,
        skippedValueCount: 0,
    };
    const root = changeValue(document.root, run);
    const { replacedIds, newKeys, skippedKeyCount, skippedValueCount } = run;
    const counts = { replacedCount: replacedIds.size, skippedKeyCount, skippedValueCount };
    if (replacedIds.size === 0) {
        return { document, ...counts };
    }
    const isSchemaChanging = newKeys.size > 0 && !isEmptySchema(document.schema);
    const schema = isSchemaChanging ? buildRenamedSchema(document, newKeys) : document.schema;
    return { document: { ...document, root, schema }, ...counts };
}

function changeValue(value: JsonValue, run: Run): JsonValue {
    if (isPrimitive(value)) {
        return run.resultIds.has(value.id) ? changePrimitive(value, run) : value;
    }
    if (!run.containerIds.has(value.id)) {
        return value;
    }
    return value.kind === "object" ? changeFields(value, run) : changeItems(value, run);
}

function changeItems(list: ListValue, run: Run): ListValue {
    const items = list.items.map((item) => {
        const value = changeValue(item.value, run);
        return value === item.value ? item : { ...item, value };
    });
    const isSame = items.every((item, index) => item === list.items[index]);
    return isSame ? list : { ...list, items };
}

function changeFields(object: ObjectValue, run: Run): ObjectValue {
    const takenKeys = new Set(object.fields.map(({ key }) => key));
    const fields = object.fields.map((field): Field => {
        const value = changeValue(field.value, run);
        const key = run.resultIds.has(field.value.id) ? changeKey(field, takenKeys, run) : field.key;
        if (key !== field.key) {
            return { ...field, key, keySource: undefined, value };
        }
        return value === field.value ? field : { ...field, value };
    });
    const isSame = fields.every((field, index) => field === object.fields[index]);
    return isSame ? object : { ...object, fields };
}

function changeKey({ key, value }: Field, takenKeys: Set<string>, run: Run): string {
    const newKey = run.query.scope === "values" ? key : replaceMatches(key, run);
    if (newKey === key) {
        return key;
    }
    if (newKey.trim() === "" || takenKeys.has(newKey)) {
        run.skippedKeyCount += 1;
        return key;
    }
    takenKeys.add(newKey);
    run.newKeys.set(value.id, newKey);
    run.replacedIds.add(value.id);
    return newKey;
}

function changePrimitive(value: PrimitiveValue, run: Run): PrimitiveValue {
    if (run.query.scope === "keys") {
        return value;
    }
    const newValue = buildChangedValue(value, run);
    if (newValue === null) {
        run.skippedValueCount += 1;
        return value;
    }
    if (newValue !== value) {
        run.replacedIds.add(value.id);
    }
    return newValue;
}

// null when the new text is no value of the same type, the same value when the text is not in it
function buildChangedValue(value: PrimitiveValue, run: Run): PrimitiveValue | null {
    switch (value.kind) {
        case "text": {
            const text = replaceMatches(value.text, run);
            return text === value.text ? value : { kind: "text", id: value.id, text };
        }
        case "number": {
            const text = replaceMatches(value.text, run);
            if (text === value.text) {
                return value;
            }
            return isNumberText(text) ? { ...value, text } : null;
        }
        case "boolean": {
            const text = replaceMatches(String(value.isTrue), run);
            if (text === String(value.isTrue)) {
                return value;
            }
            return text === "true" || text === "false" ? { ...value, isTrue: text === "true" } : null;
        }
        case "null":
            return replaceMatches("null", run) === "null" ? value : null; // no other text is a null
        default:
            return value satisfies never;
    }
}

function replaceMatches(text: string, { query, newText }: Run): string {
    return splitText(text, query)
        .map((part) => (part.isMarked ? newText : part.text))
        .join("");
}
