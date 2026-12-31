import { isIdentifier } from "../document/identifier-text";
import { EMPTY_SHAPE } from "../document/shape";
import type { Shape } from "../document/shape";
import type { Entry, Field, JsonValue, ListValue, ObjectValue } from "../document/value";

const PREVIEW_FIELDS_MAX = 3;

/**
 * Name of a field or item, for showing on screen.
 *
 * @param entry - Field or item.
 * @param index - Place in its object or list, from 0.
 * @param itemName - What to call a numbered item, such as the name of the template of its list.
 * @param shape - Settings of the value.
 * @returns Key of a field. Title or number of an item.
 */
export function buildLabel(entry: Entry, index: number, itemName = "Item", shape: Shape = EMPTY_SHAPE): string {
    if ("key" in entry) {
        return entry.key === "" ? '""' : entry.key; // JSON allows an empty key
    }
    const { value } = entry;
    if (value.kind !== "object" && value.kind !== "list") {
        return String(index + 1);
    }
    return findTitle(value, shape) ?? `${itemName} ${index + 1}`;
}

/**
 * Number of fields or items, in words.
 *
 * @param value - Object or list.
 * @returns Such as `3 fields` or `1 item`.
 */
export function buildCount(value: ObjectValue | ListValue): string {
    if (value.kind === "list") {
        return countNoun(value.items.length, "item");
    }
    return countNoun(value.fields.length, "field");
}

/**
 * Short look at what a closed object or list holds, beside the number of its fields or items.
 *
 * @param value - Object or list.
 * @param isItem - Whether it is an item. The first values then tell the items of a list apart.
 * @param templateName - Name of the template that a list follows. Undefined for none.
 * @param shape - Settings of the object or list.
 * @returns First values that are no ID, or the name of the template. Empty for neither.
 */
export function buildSummary(
    value: ObjectValue | ListValue,
    isItem: boolean,
    templateName?: string,
    shape: Shape = EMPTY_SHAPE,
): string {
    if (value.kind === "list") {
        return templateName ?? "";
    }
    if (!isItem) {
        return "";
    }
    return buildPreview(value, shape);
}

function findTitle(value: ObjectValue | ListValue, shape: Shape): string | undefined {
    if (value.kind === "list") {
        return undefined;
    }
    const titleField = findTitleField(value, shape);
    return titleField && readSingleValue(titleField.value);
}

// first filled text, most items start with a name
function findTitleField(object: ObjectValue, shape: Shape): Field | undefined {
    return object.fields.find((field) => {
        return field.value.kind === "text" && field.value.text.trim() !== "" && !isIdentifierField(field, shape);
    });
}

// says nothing to a reader. A UUID is one without the setting too
function isIdentifierField({ key, value }: Field, { fields }: Shape): boolean {
    return value.kind === "text" && (fields?.get(key)?.textType === "identifier" || isIdentifier(value.text, {}));
}

function buildPreview(object: ObjectValue, shape: Shape): string {
    const titleField = findTitleField(object, shape); // already the label
    const parts: string[] = [];
    for (const field of object.fields) {
        const text = readSingleValue(field.value);
        if (field === titleField || text === undefined || text === "" || isIdentifierField(field, shape)) {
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

function countNoun(count: number, noun: string): string {
    return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}
