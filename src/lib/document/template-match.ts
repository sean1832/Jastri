import { fitsItemKind } from "./item-kind";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { findItemTemplate, findOwnTemplate } from "./template";
import type { Template } from "./template";
import type { JsonValue } from "./value";

/**
 * Templates whose structure a value has exactly.
 *
 * @param value - Value to look at.
 * @param templates - Templates of the file.
 * @returns Templates in file order. None for a primitive value.
 */
export function findMatchingTemplates(value: JsonValue, templates: readonly Template[]): Template[] {
    return templates.filter((template) => matchesTemplate(value, template, templates));
}

/**
 * Whether a value has exactly the structure of a template: the same fields with the same kinds, in any order. The values
 * and the settings do not count.
 *
 * @param value - Value to look at.
 * @param template - Template to compare with.
 * @param templates - Templates of the file.
 * @returns True without a missing field, an extra field, and a value of another kind, those of the groups inside
 * included.
 */
export function matchesTemplate(value: JsonValue, template: Template, templates: readonly Template[]): boolean {
    return value.kind === template.value.kind && matchesAt(value, template.value, template.shape, templates);
}

function matchesAt(value: JsonValue, templateValue: JsonValue, shape: Shape, templates: readonly Template[]): boolean {
    if (value.kind === "null" || templateValue.kind === "null") {
        return true; // a blank value of any kind
    }
    if (value.kind !== templateValue.kind) {
        return false;
    }
    const linked = findOwnTemplate(templates, shape, value);
    if (linked !== undefined) {
        return matchesTemplate(value, linked, templates);
    }
    if (value.kind === "list") {
        const itemTemplate = findItemTemplate(templates, shape);
        return value.items.every((item) => {
            if (itemTemplate === undefined || item.value.kind === "null") {
                return fitsItemKind(item.value.kind, shape.itemKind);
            }
            return matchesTemplate(item.value, itemTemplate, templates);
        });
    }
    if (value.kind !== "group" || templateValue.kind !== "group") {
        return true;
    }
    const templateFields = new Map(templateValue.fields.map((field) => [field.key, field.value]));
    const keys = new Set(value.fields.map(({ key }) => key)); // a file may repeat a key
    return (
        keys.size === templateFields.size &&
        value.fields.every((field) => {
            const templateField = templateFields.get(field.key);
            const fieldShape = shape.fields?.get(field.key) ?? EMPTY_SHAPE;
            return templateField !== undefined && matchesAt(field.value, templateField, fieldShape, templates);
        })
    );
}
