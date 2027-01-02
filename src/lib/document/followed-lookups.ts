import { replaceLookupTexts } from "../formula/field-path";
import type { FieldPath, LookupStep } from "../formula/field-path";
import type { JastriDocument } from "./document";
import { findLastValue, findPathValues } from "./formula-path";
import { hasFormulas } from "./schema";
import type { Schema } from "./schema";
import { EVERY_ITEM } from "./shape";
import { buildEntryHomes, findContentHome, readHomeShape, writeHomeShape } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import { buildFindEntry, isPrimitive } from "./value";
import type { Entry, JsonValue, ObjectValue } from "./value";

/** An edit, with the document that its undo step starts from. */
export interface LookupEdit {
    /** Document at the start of the undo step, such as when the user entered the box. */
    readonly start: JastriDocument;
    readonly before: JastriDocument;
    readonly after: JastriDocument;
}

/** Formula with its new text. */
interface FollowedFormula {
    /** Home of the settings of the object that the formula is for. */
    readonly home: ShapeHome;
    readonly key: string;
    readonly formula: string;
}

/** The same object at the start, before, and after the edit. */
interface EditedValue<Value> {
    readonly start: Value;
    readonly before: Value;
    readonly after: Value;
}

const NO_TEXTS: ReadonlyMap<string, string> = new Map();

/**
 * Document after an edit, with the lookups that find an item by a text which the edit changed. They get the new text, so
 * that they still find the item. Which ones they are is known from the start of the undo step, as another item may have
 * the same text on the way. A formula that items or a template share stays, as the others still have the old text. So
 * does one that the user changes in the same undo step.
 *
 * @param edit - Document at the start, before, and after the edit.
 * @returns New document, or the one after the edit when no lookup changes.
 */
export function followLookups({ start, before, after }: LookupEdit): JastriDocument {
    if (start.root === after.root || !hasFormulas(after.schema)) {
        return after;
    }
    const followed: FollowedFormula[] = [];
    const root: EditedValue<JsonValue> = { start: start.root, before: before.root, after: after.root };
    addFollowed(root, { place: [], base: after.root }, { start, before, after }, followed);
    let changed = after;
    for (const { home, key, formula } of followed) {
        const shape = readHomeShape(changed.schema, home);
        const fields = new Map(shape.fields).set(key, { ...shape.fields?.get(key), formula });
        changed = writeHomeShape(changed, home, { ...shape, fields });
    }
    return changed;
}

function addFollowed(
    value: EditedValue<JsonValue>,
    home: ShapeHome,
    edit: LookupEdit,
    followed: FollowedFormula[],
): void {
    const { start, before, after } = value;
    if (start === after || isPrimitive(start) || isPrimitive(before) || isPrimitive(after)) {
        return;
    }
    const { schema } = edit.after;
    const contentHome = findContentHome(schema, home, after);
    const isObject = start.kind === "object" && before.kind === "object" && after.kind === "object";
    if (isObject && isOfOneObject(schema, contentHome)) {
        followed.push(...followFormulas({ start, before, after }, contentHome, edit));
    }
    const findHome = buildEntryHomes(schema, contentHome, after);
    const findStart = buildFindEntry(getEntries(start));
    const findBefore = buildFindEntry(getEntries(before));
    for (const [index, entry] of getEntries(after).entries()) {
        const { id } = entry.value;
        const startEntry = isPrimitive(entry.value) ? undefined : findStart(id, index);
        const entryBefore = startEntry && findBefore(id, index);
        if (startEntry !== undefined && entryBefore !== undefined) {
            const inner = { start: startEntry.value, before: entryBefore.value, after: entry.value };
            addFollowed(inner, findHome(entry), edit, followed);
        }
    }
}

function getEntries(value: JsonValue): readonly Entry[] {
    if (isPrimitive(value)) {
        return [];
    }
    return value.kind === "object" ? value.fields : value.items;
}

// whether no other object shares the settings
function isOfOneObject({ itemShapes }: Schema, { templateKey, mixedItem, place }: ShapeHome): boolean {
    const isShared = mixedItem !== undefined && !itemShapes.has(mixedItem.id);
    return templateKey === undefined && !isShared && !place.includes(EVERY_ITEM);
}

function followFormulas(
    object: EditedValue<ObjectValue>,
    home: ShapeHome,
    { start, before, after }: LookupEdit,
): readonly FollowedFormula[] {
    const startFields = readHomeShape(start.schema, home).fields;
    const fieldsBefore = readHomeShape(before.schema, home).fields;
    const followed: FollowedFormula[] = [];
    for (const [key, { formula }] of readHomeShape(after.schema, home).fields ?? []) {
        const startFormula = startFields?.get(key)?.formula;
        if (startFormula === undefined || !startFormula.includes("[") || formula !== fieldsBefore?.get(key)?.formula) {
            continue; // the edit is one of the formula itself
        }
        const findFormula = (current: ObjectValue): string => {
            return replaceLookupTexts(startFormula, (listPath, step) => {
                return findNewTexts(current, object.start, listPath, step);
            });
        };
        const newFormula = findFormula(object.after);
        if (newFormula !== formula && findFormula(object.before) === formula) {
            followed.push({ home, key, formula: newFormula });
        }
    }
    return followed;
}

// texts that the item of a lookup has now, by their keys. None when it is gone
function findNewTexts(
    object: ObjectValue,
    old: ObjectValue,
    listPath: FieldPath,
    step: LookupStep,
): ReadonlyMap<string, string> {
    const oldValues = findPathValues((key) => findLastValue(old, key), [...listPath, step]);
    if (oldValues.length <= listPath.length) {
        return NO_TEXTS; // it found no single item
    }
    let value: JsonValue = object;
    for (const { id } of oldValues) {
        const entry: Entry | undefined = getEntries(value).find((other) => other.value.id === id);
        if (entry === undefined) {
            return NO_TEXTS;
        }
        value = entry.value;
    }
    const texts = new Map<string, string>();
    for (const { key } of step.conditions) {
        const text = value.kind === "object" ? findLastValue(value, key) : undefined;
        if (text?.kind === "text") {
            texts.set(key, text.text);
        }
    }
    return texts;
}
