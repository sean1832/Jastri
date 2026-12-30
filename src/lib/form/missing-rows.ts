import { findMissingFields } from "../document/missing-fields";
import { copyBlank } from "../document/template";
import { copyValue } from "../document/value";
import type { Entry, Field, JsonValue, ObjectValue } from "../document/value";

/** Rows of an object, those for the fields that it lacks included. */
export interface ObjectRows {
    /** Fields in the order on screen. */
    readonly entries: readonly Entry[];
    /** Ids of the values that are not in the document. */
    readonly missingIds: ReadonlySet<number>;
}

/**
 * Rows of an object that follows a template.
 *
 * @param object - Object to show.
 * @param templateObject - Object of the template that stands for it.
 * @param drafts - Fields built before, by the field of the template. A row then keeps its box while the user fills it.
 * New ones are added.
 * @returns Rows. A missing field stands where it would be added.
 */
export function buildObjectRows(
    object: ObjectValue,
    templateObject: ObjectValue,
    drafts: WeakMap<Field, Field>,
): ObjectRows {
    const usedIds = new Set(object.fields.map(({ value }) => value.id));
    const entries: Entry[] = [];
    const missingIds = new Set<number>();
    const missingFields = findMissingFields(object, templateObject);
    for (let index = 0; index <= object.fields.length; index++) {
        for (const { templateField, index: missingIndex } of missingFields) {
            if (missingIndex !== index) {
                continue;
            }
            let draft = drafts.get(templateField);
            if (draft === undefined || usedIds.has(draft.value.id)) {
                draft = buildDraft(templateField); // the last one was filled, then renamed
                drafts.set(templateField, draft);
            }
            entries.push(draft);
            missingIds.add(draft.value.id);
        }
        if (index < object.fields.length) {
            entries.push(object.fields[index]);
        }
    }
    return { entries, missingIds };
}

/**
 * Whether a missing value is added with a button. The others have a box to type into.
 *
 * @param value - Value of the missing field.
 * @returns True for an object, a list, and a null.
 */
export function isOffered(value: JsonValue): boolean {
    return value.kind === "object" || value.kind === "list" || value.kind === "null";
}

// a box starts empty, an object or list as a new item would have it
function buildDraft({ key, value }: Field): Field {
    return { key, value: isOffered(value) ? copyValue(value) : copyBlank(value) };
}
