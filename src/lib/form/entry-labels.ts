import { isUuid } from "../document/uuid";
import type { Entry, Field, JsonValue, ListValue, ObjectValue } from "../document/value";

const PREVIEW_FIELDS_MAX = 3;

/**
 * Name of a field or item, for showing on screen.
 *
 * @param entry - Field or item.
 * @param index - Place in its object or list, from 0.
 * @param itemName - What to call a numbered item, such as the name of the template of its list.
 * @returns Key of a field. Title or number of an item.
 */
export function buildLabel(entry: Entry, index: number, itemName = "Item"): string {
    if ("key" in entry) {
        return entry.key === "" ? '""' : entry.key; // JSON allows an empty key
    }
    const { value } = entry;
    if (value.kind !== "object" && value.kind !== "list") {
        return String(index + 1);
    }
    return findTitle(value) ?? `${itemName} ${index + 1}`;
}

/**
 * Short look at what a closed object or list holds.
 *
 * @param value - Object or list.
 * @param isItem - Whether it is an item. The first values then tell the items of a list apart.
 * @param templateName - Name of the template that a list follows. Undefined for none.
 * @returns First values that are no UUID, or the number of fields or items.
 */
export function buildSummary(value: ObjectValue | ListValue, isItem: boolean, templateName?: string): string {
    if (value.kind === "list") {
        const count = buildCount(value.items.length, "item");
        return templateName === undefined ? count : `${count}, ${templateName}`;
    }
    const preview = isItem ? buildPreview(value) : "";
    return preview || buildCount(value.fields.length, "field");
}

function findTitle(value: ObjectValue | ListValue): string | undefined {
    if (value.kind === "list") {
        return undefined;
    }
    const titleField = findTitleField(value);
    return titleField && readSingleValue(titleField.value);
}

// first filled text, most items start with a name. A UUID says nothing to a reader
function findTitleField(object: ObjectValue): Field | undefined {
    return object.fields.find(({ value }) => {
        return value.kind === "text" && value.text.trim() !== "" && !isUuid(value.text);
    });
}

function buildPreview(object: ObjectValue): string {
    const titleField = findTitleField(object); // already the label
    const parts: string[] = [];
    for (const field of object.fields) {
        const text = readSingleValue(field.value);
        if (field === titleField || text === undefined || text === "" || isUuid(text)) {
            continue;
        }
        parts.push(`${field.key}: ${text}`);
        if (parts.length === PREVIEW_FIELDS_MAX) {
            break;
        }
    }
    return parts.join(", ");
}

// undefined for an object, a list, and null
function readSingleValue(value: JsonValue): string | undefined {
    switch (value.kind) {
        case "text":
        case "number":
            return value.text;
        case "boolean":
            return String(value.isTrue);
        case "null":
        case "object":
        case "list":
            return undefined;
        default:
            return value satisfies never;
    }
}

function buildCount(count: number, noun: string): string {
    return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}
