import { isColorText } from "./color-text";
import { splitDateTime } from "./date-time-text";
import { describeIdentifier, isIdentifier } from "./identifier-text";
import { fitsItemKind } from "./item-kind";
import type { FieldSettings, ItemKind, Settings, Shape } from "./shape";
import { findItemTemplate } from "./template";
import type { Template } from "./template";
import { readUrl } from "./url-text";
import type { Item, JsonValue, ListValue, ObjectValue } from "./value";

/** What is wrong with a value. */
export interface Problem {
    /** One sentence for the user. */
    readonly message: string;
    /** Closest number without the problem, as text. Undefined when no number fits. */
    readonly nearestNumber?: string;
}

/** Smallest and largest number that a place takes, as text. Undefined for no limit. */
export type Limits = Pick<Settings, "minimum" | "maximum">;

/**
 * Problem of a value with the settings of its place.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns First problem, null without one.
 */
export function checkValue(value: JsonValue, shape: Shape, label: string): Problem | null {
    return (
        checkRequired(value, shape, label) ??
        checkNumber(value, shape, label) ??
        checkChoice(value, shape, label) ??
        checkDateTime(value, shape, label) ??
        checkColor(value, shape, label) ??
        checkUrl(value, shape, label) ??
        checkIdentifier(value, shape, label)
    );
}

/**
 * Problem of a required field that is blank.
 *
 * @param value - Value of the field. Undefined when the object lacks it.
 * @param settings - Settings of the field.
 * @param label - Name of the field, for the message.
 * @returns Problem, null for a field that is filled in or not required. False, 0, and an empty object or list are not
 * blank.
 */
export function checkRequired(
    value: JsonValue | undefined,
    { isRequired }: FieldSettings,
    label: string,
): Problem | null {
    const isBlank = value === undefined || value.kind === "null" || (value.kind === "text" && value.text === "");
    return isRequired && isBlank ? { message: `${label} must be filled in.` } : null;
}

/**
 * Fields whose key an earlier field of the object has. JSON allows them, but most programs read only one of the values.
 *
 * @param container - Object to check.
 * @returns Ids of the values in those fields. Empty for a list.
 */
export function findRepeatedIds(container: ObjectValue | ListValue): ReadonlySet<number> {
    const repeatedIds = new Set<number>();
    const keys = new Set<string>();
    for (const { key, value } of container.kind === "object" ? container.fields : []) {
        if (keys.has(key)) {
            repeatedIds.add(value.id);
        }
        keys.add(key);
    }
    return repeatedIds;
}

/**
 * Values that several items of a list have in a unique field. Blank ones do not count.
 *
 * @param items - Items of a list of one type.
 * @param itemShape - Settings that the items share.
 * @returns Ids of the values, the first one of each repeat included.
 */
export function findRepeatedValueIds(items: readonly Item[], itemShape: Shape): ReadonlySet<number> {
    const repeatedIds = new Set<number>();
    for (const [uniqueKey, { isUnique }] of itemShape.fields ?? []) {
        if (!isUnique) {
            continue;
        }
        const firstIds = new Map<string, number>();
        for (const { value: item } of items) {
            const value = item.kind === "object" ? item.fields.find(({ key }) => key === uniqueKey)?.value : undefined;
            const text = value === undefined ? null : buildComparedText(value);
            if (value === undefined || text === null) {
                continue;
            }
            const firstId = firstIds.get(text);
            if (firstId === undefined) {
                firstIds.set(text, value.id);
                continue;
            }
            repeatedIds.add(firstId);
            repeatedIds.add(value.id);
        }
    }
    return repeatedIds;
}

/**
 * Whether a value can be in a unique field.
 *
 * @param value - Value of the field.
 * @returns True for a text and a number, and for a null, as that is often a cleared number.
 */
export function isComparable({ kind }: JsonValue): boolean {
    return kind === "text" || kind === "number" || kind === "null";
}

// the same for equal values, null for one that is not compared
function buildComparedText(value: JsonValue): string | null {
    if (value.kind === "text") {
        return value.text === "" ? null : JSON.stringify(value.text);
    }
    if (value.kind !== "number") {
        return null;
    }
    const number = Number(value.text);
    // a double would round two long integers to the same one
    const isRounded = Number.isInteger(number) && !Number.isSafeInteger(number);
    return isRounded ? value.text : String(number);
}

/**
 * Problem of a number that does not fit its settings.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for a number that fits and for any other value. Null too for a number with a max below the min.
 */
export function checkNumber(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "number") {
        return null;
    }
    const { minimum, maximum, isInteger } = shape;
    const number = Number(value.text);
    const isBelow = minimum !== undefined && number < Number(minimum);
    const isAbove = maximum !== undefined && number > Number(maximum);
    const hasBothLimits = minimum !== undefined && maximum !== undefined;
    if (hasBothLimits && Number(minimum) > Number(maximum)) {
        return null; // the settings form reports it
    }
    if (hasBothLimits && (isBelow || isAbove)) {
        const message = `${label} must be from ${minimum} to ${maximum}.`;
        return { message, nearestNumber: findNearestNumber(value.text, shape) };
    }
    if (isBelow) {
        return { message: `${label} must be ${minimum} or more.`, nearestNumber: findNearestNumber(value.text, shape) };
    }
    if (isAbove) {
        return { message: `${label} must be ${maximum} or less.`, nearestNumber: findNearestNumber(value.text, shape) };
    }
    if (isInteger && Number.isFinite(number) && !Number.isInteger(number)) {
        return { message: `${label} must be an integer.`, nearestNumber: findNearestNumber(value.text, shape) };
    }
    return null;
}

/**
 * Problem of a choice whose text is none of its options.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for an option, for a blank text, for a choice without options, and for any other value.
 */
export function checkChoice(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "text" || shape.textType !== "choice" || shape.options === undefined) {
        return null;
    }
    if (value.text === "" || shape.options.includes(value.text)) {
        return null;
    }
    return { message: `${label} must be one of its options.` };
}

/**
 * Problem of a date and time field whose text is something else.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for a date, a time, both, a blank text, and for any other value.
 */
export function checkDateTime(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "text" || shape.textType !== "dateTime" || splitDateTime(value.text) !== null) {
        return null;
    }
    return { message: `${label} must be a date or time, such as 2026-12-28 or 14:30:00.` };
}

/**
 * Problem of a color field whose text is something else.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for a color, a blank text, and for any other value.
 */
export function checkColor(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "text" || shape.textType !== "color" || value.text === "" || isColorText(value.text)) {
        return null;
    }
    return { message: `${label} must be a hex or RGB colour, such as #3994bc or rgb(57, 148, 188).` };
}

/**
 * Problem of a URL field whose text is something else.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for an `http` or `https` address, a blank text, and for any other value.
 */
export function checkUrl(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "text" || shape.textType !== "url" || value.text === "" || readUrl(value.text) !== null) {
        return null;
    }
    return { message: `${label} must be a web address, such as https://example.com.` };
}

/**
 * Problem of an ID field whose text is something else.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for an ID in the style of its place, a blank text, and for any other value.
 */
export function checkIdentifier(value: JsonValue, shape: Shape, label: string): Problem | null {
    if (value.kind !== "text" || shape.textType !== "identifier" || value.text === "") {
        return null;
    }
    return isIdentifier(value.text, shape) ? null : { message: `${label} must be ${describeIdentifier(shape)}.` };
}

/** Kinds of JSON with their article, for messages. */
export const KIND_NAMES: Readonly<Record<ItemKind, string>> = {
    mixed: "of any type",
    text: "a text",
    number: "a number",
    boolean: "a boolean",
    object: "an object",
    list: "a list",
};

/**
 * Problem of an item that is not what its list holds, such as after an edit by another program.
 *
 * @param value - Value of the item.
 * @param listShape - Settings of the list.
 * @param templates - Templates of the file.
 * @param label - Name of the item, for the message.
 * @returns Problem, null for an item that fits.
 */
export function checkItemKind(
    value: JsonValue,
    listShape: Shape,
    templates: readonly Template[],
    label: string,
): Problem | null {
    const itemKind = findItemTemplate(templates, listShape)?.value.kind ?? listShape.itemKind;
    if (itemKind === undefined || fitsItemKind(value.kind, itemKind)) {
        return null;
    }
    return { message: `${label} must be ${KIND_NAMES[itemKind]}.` };
}

/**
 * Limits that a number can reach. Where only integers fit, a limit such as 9.5 moves inwards to 9.
 *
 * @param settings - Settings of the number.
 * @returns Limits. The max is below the min when no number fits.
 */
export function resolveLimits({ minimum, maximum, isInteger }: Settings): Limits {
    if (!isInteger) {
        return { minimum, maximum };
    }
    return { minimum: roundLimit(minimum, Math.ceil), maximum: roundLimit(maximum, Math.floor) };
}

// a limit that is an integer stays as written
function roundLimit(limit: string | undefined, round: (number: number) => number): string | undefined {
    if (limit === undefined || Number.isInteger(Number(limit))) {
        return limit;
    }
    return String(round(Number(limit)));
}

function findNearestNumber(text: string, settings: Settings): string | undefined {
    const { minimum, maximum } = resolveLimits(settings);
    if (minimum !== undefined && maximum !== undefined && Number(minimum) > Number(maximum)) {
        return undefined;
    }
    const number = settings.isInteger ? Math.round(Number(text)) : Number(text);
    if (minimum !== undefined && number < Number(minimum)) {
        return minimum;
    }
    if (maximum !== undefined && number > Number(maximum)) {
        return maximum;
    }
    return String(number);
}
