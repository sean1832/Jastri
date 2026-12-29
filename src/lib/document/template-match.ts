import { fitsItemKind } from "./item-kind";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { findItemTemplate, findOwnTemplate } from "./template";
import type { Template } from "./template";
import type { JsonValue } from "./value";

/**
 * Templates that a value could follow.
 *
 * @param value - Value to look at.
 * @param templates - Templates of the file.
 * @returns Templates that fit, those without a missing field first. None for a primitive value.
 */
export function findMatchingTemplates(value: JsonValue, templates: readonly Template[]): Template[] {
    const fitting = templates.flatMap((template) => {
        const missingNames = findMissingNames(value, template, templates);
        return missingNames === null ? [] : [{ template, isExact: missingNames.length === 0 }];
    });
    const sorted = fitting.toSorted((match, other) => Number(other.isExact) - Number(match.isExact));
    return sorted.map(({ template }) => template);
}

/**
 * Fields that a value lacks to have the structure of a template. The order of the fields, the values, and the settings
 * do not count.
 *
 * @param value - Value to look at.
 * @param template - Template to compare with.
 * @param templates - Templates of the file.
 * @returns Labels or keys such as "size > cm", empty for the same structure. Null when the value does not fit: it has an extra
 * field, a value of another kind, or none of the fields.
 */
export function findMissingNames(
    value: JsonValue,
    template: Template,
    templates: readonly Template[],
): readonly string[] | null {
    const missingNames = new Set<string>();
    if (!fitsTemplate(value, template, [], templates, missingNames)) {
        return null;
    }
    const isEmptyGroup = value.kind === "group" && value.fields.length === 0;
    return isEmptyGroup && missingNames.size > 0 ? null : [...missingNames];
}

function fitsTemplate(
    value: JsonValue,
    template: Template,
    names: readonly string[],
    templates: readonly Template[],
    missingNames: Set<string>,
): boolean {
    return (
        value.kind === template.value.kind &&
        fitsAt(value, template.value, template.shape, names, templates, missingNames)
    );
}

function fitsAt(
    value: JsonValue,
    templateValue: JsonValue,
    shape: Shape,
    names: readonly string[],
    templates: readonly Template[],
    missingNames: Set<string>,
): boolean {
    if (value.kind === "null" || templateValue.kind === "null") {
        return true; // a blank value of any kind
    }
    if (value.kind !== templateValue.kind) {
        return false;
    }
    const linked = findOwnTemplate(templates, shape, value);
    if (linked !== undefined) {
        return fitsTemplate(value, linked, names, templates, missingNames);
    }
    if (value.kind === "list") {
        const itemTemplate = findItemTemplate(templates, shape);
        return value.items.every((item) => {
            if (itemTemplate === undefined || item.value.kind === "null") {
                return fitsItemKind(item.value.kind, shape.itemKind);
            }
            return fitsTemplate(item.value, itemTemplate, names, templates, missingNames);
        });
    }
    if (value.kind !== "group" || templateValue.kind !== "group") {
        return true;
    }
    const templateFields = new Map(templateValue.fields.map((field) => [field.key, field.value]));
    const isFitting = value.fields.every((field) => {
        const templateField = templateFields.get(field.key);
        const fieldShape = shape.fields?.get(field.key) ?? EMPTY_SHAPE;
        return (
            templateField !== undefined &&
            fitsAt(
                field.value,
                templateField,
                fieldShape,
                [...names, fieldShape.label ?? field.key],
                templates,
                missingNames,
            )
        );
    });
    if (!isFitting) {
        return false;
    }
    const presentKeys = new Set(value.fields.map(({ key }) => key));
    for (const key of templateFields.keys()) {
        if (!presentKeys.has(key)) {
            missingNames.add([...names, shape.fields?.get(key)?.label ?? key].join(" > "));
        }
    }
    return true;
}
