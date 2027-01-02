import { findFieldValue, findFormulaDetails, findResultProblems, findTemplateObject } from "../document/results";
import type { FormulaDetails, ResultProblem } from "../document/results";
import { EVERY_ITEM, pickFieldSettings } from "../document/shape";
import type { FieldSettings, Shape } from "../document/shape";
import { findContentHome, findPlacedEntries, isSharedHome, readHomeShape } from "../document/shape-home";
import type { Content, PlacedEntry, ShapeHome } from "../document/shape-home";
import { findItemTemplate } from "../document/template";
import type { Template } from "../document/template";
import type { Field, JsonValue, ObjectValue } from "../document/value";
import type { FindFieldValue } from "../formula/calculation";
import { buildLabel } from "./entry-labels";

/** A field with the object that holds it. */
export interface PlacedField {
    readonly field: Field;
    readonly object: ObjectValue;
}

/** The value of a selected row, as the side panel shows it. */
export interface SelectedValue {
    readonly value: JsonValue;
    /** Name of the field or item on screen. */
    readonly name: string;
    /** Field that holds the value, for its key. Undefined for an item and for the root. */
    readonly placedField?: PlacedField;
    /** Settings that belong to the field, not to its value. Undefined for an item and for the root. */
    readonly field?: FieldSettings;
    /** Whether the value is in a field that the items of a list of one type share, or the copies of a template. */
    readonly isItemField?: boolean;
    /** Settings of the value. */
    readonly shape: Shape;
    /** What is wrong with the formula or its result. Undefined when nothing is, and without a formula. */
    readonly resultProblem?: ResultProblem;
    /** Find the fields that a formula of the field can name, and its result. Undefined for an item and for the root. */
    readonly findFormulaDetails?: () => FormulaDetails;
    /** Gives the fields beside the value, for a calculation. Undefined for an item and for the root. */
    readonly findOtherValue?: FindFieldValue;
    /** Which values its settings apply to, such as "every Dish". Undefined for this value alone. */
    readonly reach?: string;
    /** Name of the place of its settings. Values that share their settings have the same one. */
    readonly settingsPlace: string;
}

/**
 * Values of the selected rows, with their names and settings.
 *
 * @param content - Values and settings on screen.
 * @param ids - Ids of the values. The root can only be selected alone.
 * @param template - Template that the values belong to. Undefined for the data.
 * @returns Selected values in file order. None for one that is not in the file, such as a missing field.
 */
export function findSelectedValues(
    content: Content,
    ids: ReadonlySet<number>,
    template?: Template,
): readonly SelectedValue[] {
    const { root, schema } = content;
    if (!ids.has(root.id)) {
        return findPlacedEntries(content, ids).map((placed) => buildSelectedValue(content, placed, template));
    }
    const home = { place: [], base: root };
    return [
        {
            value: root,
            name: "Value",
            shape: readHomeShape(schema, findContentHome(schema, home, root)),
            reach: findReach(content, home, template),
            settingsPlace: nameSettingsPlace(home),
        },
    ];
}

function buildSelectedValue(
    content: Content,
    { entry, container, index, home, containerHome }: PlacedEntry,
    template: Template | undefined,
): SelectedValue {
    const { schema } = content;
    const { value } = entry;
    const shape = readHomeShape(schema, findContentHome(schema, home, value));
    const selected = {
        value,
        shape,
        reach: findReach(content, home, template),
        settingsPlace: nameSettingsPlace(home),
    };
    if (container.kind === "object" && "key" in entry) {
        const objectShape = readHomeShape(schema, containerHome);
        const settings = {
            shape: objectShape,
            templateObject: findTemplateObject(schema, containerHome),
            templates: schema.templates,
        };
        const resultProblems = shape.formula === undefined ? undefined : findResultProblems(container, settings);
        return {
            ...selected,
            resultProblem: resultProblems?.get(entry.key),
            findFormulaDetails: () => findFormulaDetails(container, settings, entry.key),
            findOtherValue: (key) => findFieldValue(container, settings, key),
            name: buildLabel(entry, index),
            placedField: { field: entry, object: container },
            field: pickFieldSettings(readHomeShape(schema, home)),
            isItemField: isFieldOfItem(home, template),
        };
    }
    if (value.kind === "object" || value.kind === "list") {
        const itemName = findItemTemplate(schema.templates, readHomeShape(schema, containerHome))?.name;
        return { ...selected, name: buildLabel(entry, index, itemName, shape) };
    }
    return { ...selected, name: `Item ${index + 1}` }; // its row shows only the number
}

// no key is a number, so an item never has the name of a field
function nameSettingsPlace({ templateKey, mixedItem, place }: ShapeHome): string {
    return JSON.stringify([templateKey, mixedItem?.id, place.map((step) => (step === EVERY_ITEM ? 0 : step))]);
}

// directly in the item. Without a template key, a template is the one whose page is open
function isFieldOfItem({ templateKey, mixedItem, place }: ShapeHome, template: Template | undefined): boolean {
    if (place.length > 1) {
        return place.at(-2) === EVERY_ITEM;
    }
    return mixedItem === undefined && (templateKey !== undefined || template !== undefined);
}

function findReach({ schema }: Content, home: ShapeHome, template: Template | undefined): string | undefined {
    const owner = schema.templates.find(({ key }) => key === home.templateKey) ?? template;
    if (owner !== undefined) {
        return `every ${owner.name}`;
    }
    return isSharedHome(home) ? "every item" : undefined;
}
