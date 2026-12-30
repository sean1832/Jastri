import { findParent } from "../document/edits";
import { EVERY_ITEM, pickFieldSettings } from "../document/shape";
import type { FieldSettings, Shape } from "../document/shape";
import { findOwnHome, findShapeHome, isSharedHome, readHomeShape } from "../document/shape-home";
import type { Content, ShapeHome } from "../document/shape-home";
import { findItemTemplate } from "../document/template";
import type { Template } from "../document/template";
import type { Entry, JsonValue } from "../document/value";
import { buildLabel } from "./entry-labels";

/** The value of the selected row, as the side panel shows it. */
export interface SelectedValue {
    readonly value: JsonValue;
    /** Name of the field or item on screen. */
    readonly name: string;
    /** Settings that belong to the field, not to its value. Undefined for an item and for the root. */
    readonly field?: FieldSettings;
    /** Whether the value is in a field that the items of a list of one type share, or the copies of a template. */
    readonly isItemField?: boolean;
    /** Settings of the value. */
    readonly shape: Shape;
    /** Which values its settings reach, such as "Applies to every Dish". Undefined for this value alone. */
    readonly reach?: string;
}

/**
 * Value of the selected row, with its name and settings.
 *
 * @param content - Values and settings on screen.
 * @param id - Id of the value.
 * @param template - Template that the values belong to. Undefined for the data.
 * @returns Selected value, undefined for one that is not in the file, such as a missing field.
 */
export function findSelectedValue(content: Content, id: number, template?: Template): SelectedValue | undefined {
    const home = findShapeHome(content, id);
    const ownHome = findOwnHome(content, id);
    if (home === undefined || ownHome === undefined) {
        return undefined;
    }
    const shape = readHomeShape(content.schema, home);
    const reach = findReach(content, ownHome, template);
    const parent = findParent(content.root, id);
    if (parent === undefined) {
        return { value: content.root, name: "Value", shape, reach };
    }
    const entries: readonly Entry[] = parent.kind === "object" ? parent.fields : parent.items;
    const index = entries.findIndex((entry) => entry.value.id === id);
    const entry = entries[index];
    const { value } = entry;
    if ("key" in entry) {
        const field = pickFieldSettings(readHomeShape(content.schema, ownHome));
        const isItemField = isFieldOfItem(ownHome, template);
        return { value, name: buildLabel(entry, index), field, isItemField, shape, reach };
    }
    if (value.kind === "object" || value.kind === "list") {
        return { value, name: buildLabel(entry, index, findItemName(content, parent.id), shape), shape, reach };
    }
    return { value, name: `Item ${index + 1}`, shape, reach }; // its row shows only the number
}

function findItemName(content: Content, listId: number): string | undefined {
    const home = findShapeHome(content, listId);
    const { schema } = content;
    return home && findItemTemplate(schema.templates, readHomeShape(schema, home))?.name;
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
        return `Applies to every ${owner.name}`;
    }
    return isSharedHome(home) ? "Applies to every item" : undefined;
}
