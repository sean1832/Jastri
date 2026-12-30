import type { JastriDocument } from "./document";
import { readPointer, writePointer } from "./json-pointer";
import type { SavedItem, SavedSchema, Schema } from "./schema";
import type { Shape } from "./shape";
import { hashValue } from "./value-hash";
import type { JsonValue } from "./value";

/** A schema for the values of an open file. */
export interface ResolvedSchema {
    readonly schema: Schema;
    /** Keys of the lists with items whose settings were left out. Empty for a list without a key. No key twice. */
    readonly resetKeys: readonly string[];
}

/**
 * Schema of a document as a schema file holds it. The items of mixed lists are named by path, as ids do not last.
 *
 * @param document - Document to save.
 * @returns Schema with the settings of items in file order.
 */
export function buildSavedSchema({ root, schema }: Pick<JastriDocument, "root" | "schema">): SavedSchema {
    const { rootShape, templates, itemShapes, isLocked } = schema;
    const items: SavedItem[] = [];
    if (itemShapes.size > 0) {
        addSavedItems(root, [], itemShapes, items);
    }
    return { rootShape, templates, items, isLocked };
}

function addSavedItems(
    value: JsonValue,
    steps: readonly (string | number)[],
    itemShapes: ReadonlyMap<number, Shape>,
    savedItems: SavedItem[],
): void {
    if (value.kind === "object") {
        for (const field of value.fields) {
            if (field.value.kind === "object" || field.value.kind === "list") {
                addSavedItems(field.value, [...steps, field.key], itemShapes, savedItems);
            }
        }
        return;
    }
    if (value.kind !== "list") {
        return;
    }
    for (const [index, { value: item }] of value.items.entries()) {
        const shape = itemShapes.get(item.id);
        if (shape !== undefined) {
            savedItems.push({ path: writePointer([...steps, index]), hash: hashValue(item), shape });
        }
        if (item.kind === "object" || item.kind === "list") {
            addSavedItems(item, [...steps, index], itemShapes, savedItems);
        }
    }
}

/**
 * Schema for the values of a file. An item that another program moved keeps its settings, as its hash tells it apart.
 * One that it changed loses them, and so does one that may be any of several equal items.
 *
 * @param root - Root of the file.
 * @param savedSchema - Schema from a schema file.
 * @returns Schema by the ids of the values, and the lists that lost settings.
 */
export function resolveSavedSchema(root: JsonValue, savedSchema: SavedSchema): ResolvedSchema {
    const { rootShape, templates, items, isLocked } = savedSchema;
    const itemShapes = new Map<number, Shape>();
    const movedItems: SavedItem[] = [];
    for (const savedItem of items) {
        const item = findItemAt(root, savedItem.path);
        if (item === undefined || hashValue(item) !== savedItem.hash) {
            movedItems.push(savedItem);
            continue;
        }
        itemShapes.set(item.id, savedItem.shape);
    }

    const resetKeys = new Set<string>();
    const itemsByPlace = new Map<string, ReadonlyMap<string, readonly JsonValue[]>>();
    for (const { path, hash, shape } of movedItems) {
        const place = path.replace(/\/\d+(?=\/|$)/g, "/*");
        const itemsByHash = itemsByPlace.get(place) ?? groupByHash(findItemsLike(root, path));
        itemsByPlace.set(place, itemsByHash);
        const candidates = (itemsByHash.get(hash) ?? []).filter(({ id }) => !itemShapes.has(id));
        if (candidates.length !== 1) {
            resetKeys.add(findListKey(path)); // changed, or no way to tell which one it was
            continue;
        }
        itemShapes.set(candidates[0].id, shape);
    }
    return { schema: { rootShape, templates, itemShapes, isLocked }, resetKeys: [...resetKeys] };
}

// undefined when nothing is there, or no item
function findItemAt(root: JsonValue, path: string): JsonValue | undefined {
    let value: JsonValue | undefined = root;
    let isItem = false;
    for (const step of readPointer(path) ?? []) {
        isItem = value?.kind === "list";
        if (value?.kind === "object") {
            value = value.fields.find(({ key }) => key === step)?.value;
            continue;
        }
        value = value?.kind === "list" ? value.items[Number(step)]?.value : undefined;
    }
    return isItem ? value : undefined;
}

// the items of the same list, and of its like in the other items around it, such as the tags of every dish
function findItemsLike(root: JsonValue, path: string): readonly JsonValue[] {
    const steps = readPointer(path) ?? [];
    let values: readonly JsonValue[] = [root];
    for (const step of steps) {
        const isNumber = /^\d+$/.test(step);
        values = values.flatMap((value) => {
            if (value.kind === "list") {
                return isNumber ? value.items.map((item) => item.value) : [];
            }
            const fields = value.kind === "object" ? value.fields : [];
            return fields.filter(({ key }) => key === step).map((field) => field.value);
        });
    }
    return values;
}

function groupByHash(values: readonly JsonValue[]): ReadonlyMap<string, readonly JsonValue[]> {
    const groups = new Map<string, JsonValue[]>();
    for (const value of values) {
        const hash = hashValue(value);
        const group = groups.get(hash);
        if (group === undefined) {
            groups.set(hash, [value]);
            continue;
        }
        group.push(value);
    }
    return groups;
}

function findListKey(path: string): string {
    const steps = readPointer(path) ?? [];
    return steps.findLast((step) => !/^\d+$/.test(step)) ?? "";
}
