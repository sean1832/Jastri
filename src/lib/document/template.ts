import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { copyValue } from "./value";
import type { JsonValue, ListValue, ObjectValue } from "./value";

/** A named object or list that new items are copied from. */
export interface Template {
    /** Name in references to the template. It stays when the user renames the template. */
    readonly key: string;
    /** Name on screen. */
    readonly name: string;
    /** A new item, with its default values. */
    readonly value: ObjectValue | ListValue;
    /** Settings of every item that follows the template. */
    readonly shape: Shape;
}

/**
 * Template that a list follows.
 *
 * @param templates - Templates of the file.
 * @param listShape - Shape of the list.
 * @returns Template, undefined for a list that takes any type and for one whose template is gone.
 */
export function findItemTemplate(templates: readonly Template[], listShape: Shape): Template | undefined {
    if (listShape.itemTemplateKey === undefined) {
        return undefined;
    }
    return templates.find(({ key }) => key === listShape.itemTemplateKey);
}

/**
 * Template that a value follows on its own, such as a copy in an object.
 *
 * @param templates - Templates of the file.
 * @param shape - Settings of the place of the value.
 * @param value - Value to look at.
 * @returns Template, undefined without a link, when the template is gone, and for a value of another kind.
 */
export function findOwnTemplate(templates: readonly Template[], shape: Shape, value: JsonValue): Template | undefined {
    if (shape.templateKey === undefined) {
        return undefined;
    }
    return templates.find((template) => template.key === shape.templateKey && template.value.kind === value.kind);
}

/**
 * Shape that every item of a list shares.
 *
 * @param templates - Templates of the file.
 * @param listShape - Shape of the list.
 * @returns Shape of the template that the list follows, else the one of the list itself. Empty without settings.
 */
export function resolveItemShape(templates: readonly Template[], listShape: Shape): Shape {
    return findItemTemplate(templates, listShape)?.shape ?? listShape.items ?? EMPTY_SHAPE;
}

/**
 * Copy of a value with nothing filled in.
 *
 * @param value - Value to copy.
 * @returns Same fields and types with new ids. Texts and lists are empty, numbers are 0, and booleans are false.
 */
export function copyBlank<V extends JsonValue>(value: V): V {
    return clear(copyValue(value)) as V; // keeps the kind
}

function clear(value: JsonValue): JsonValue {
    const { id } = value;
    switch (value.kind) {
        case "text":
            return { kind: "text", id, text: "" };
        case "number":
            return { kind: "number", id, text: "0" };
        case "boolean":
            return { kind: "boolean", id, isTrue: false };
        case "null":
            return value;
        case "object":
            return { ...value, fields: value.fields.map((field) => ({ ...field, value: clear(field.value) })) };
        case "list":
            return { kind: "list", id, items: [] };
        default:
            return value satisfies never;
    }
}
