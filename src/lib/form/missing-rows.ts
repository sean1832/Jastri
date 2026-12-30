import { findMissingFields, findOldPlace } from "../document/missing-fields";
import type { ClearedField } from "../document/missing-fields";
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

/** Row for a field that is not in the document. */
interface Draft {
    readonly templateField?: Field; // undefined for a cleared field
    readonly field: Field;
    readonly clearedField?: ClearedField;
}

/** Fields that one object lacks. Each keeps its row from one edit to the next, and its box while the user fills it. */
export class MissingRows {
    private readonly drafts = new Map<string, Draft>(); // by key

    /**
     * Rows of an object that follows a template.
     *
     * @param object - Object to show.
     * @param templateObject - Object of the template that stands for it.
     * @returns Rows. A missing field stands where it would be added.
     */
    build(object: ObjectValue, templateObject: ObjectValue): ObjectRows {
        const usedIds = new Set(object.fields.map(({ value }) => value.id));
        const missingFields = findMissingFields(object, templateObject).map(({ templateField, index }) => {
            const { field, clearedField } = this.resolveDraft(templateField, usedIds);
            const oldPlace = clearedField && findOldPlace(object, clearedField);
            return { field, index: oldPlace ?? index };
        });
        const entries: Entry[] = [];
        for (let index = 0; index <= object.fields.length; index++) {
            const fieldsHere = missingFields.filter((missing) => missing.index === index);
            entries.push(...fieldsHere.map(({ field }) => field));
            if (index < object.fields.length) {
                entries.push(object.fields[index]);
            }
        }
        return { entries, missingIds: new Set(missingFields.map(({ field }) => field.value.id)) };
    }

    /**
     * Keep the row of a field that the user cleared, at its place.
     *
     * @param clearedField - Field that was cleared out of the object.
     */
    keep(clearedField: ClearedField): void {
        const { field } = clearedField;
        this.drafts.set(field.key, { field, clearedField });
    }

    /**
     * Field as the user cleared it.
     *
     * @param key - Key of the field.
     * @returns Cleared field, undefined for one that was not cleared.
     */
    findCleared(key: string): ClearedField | undefined {
        return this.drafts.get(key)?.clearedField;
    }

    /**
     * Give up the row of a field that goes to another object, which shows it from then on.
     *
     * @param valueId - Id of the value in the field.
     */
    forget(valueId: number): void {
        for (const [key, { field }] of this.drafts) {
            if (field.value.id === valueId) {
                this.drafts.delete(key);
            }
        }
    }

    private resolveDraft(templateField: Field, usedIds: ReadonlySet<number>): Draft {
        const { key, value } = templateField;
        const draft = this.drafts.get(key);
        const isFitting =
            draft?.clearedField === undefined
                ? draft?.templateField === templateField
                : draft.field.value.kind === value.kind;
        if (draft !== undefined && isFitting && !usedIds.has(draft.field.value.id)) {
            return draft;
        }
        // the first one, or the last one was filled, then renamed
        const newDraft: Draft = { templateField, field: buildField(templateField) };
        this.drafts.set(key, newDraft);
        return newDraft;
    }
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
function buildField({ key, value }: Field): Field {
    return { key, value: isOffered(value) ? copyValue(value) : copyBlank(value) };
}
