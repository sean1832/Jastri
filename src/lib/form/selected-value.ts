import { findParent } from "../document/edits";
import { pickFieldSettings } from "../document/shape";
import type { FieldSettings, Shape } from "../document/shape";
import { findOwnHome, findShapeHome, isSharedHome, readHomeShape } from "../document/shape-home";
import type { Content, ShapeHome } from "../document/shape-home";
import { findItemTemplate } from "../document/template";
import type { Template } from "../document/template";
import type { Entry, JsonValue } from "../document/value";
import { buildLabel } from "./entry-labels";

/** A field with the settings that belong to it, not to its value. */
export interface SelectedField extends FieldSettings {
    readonly key: string;
}

/** The value of the selected row, as the side panel shows it. */
export interface SelectedValue {
    readonly value: JsonValue;
    /** Name of the field or item on screen. */
    readonly name: string;
    /** Undefined for an item and for the root. */
    readonly field?: SelectedField;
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
    const entries: readonly Entry[] = parent.kind === "group" ? parent.fields : parent.items;
    const index = entries.findIndex((entry) => entry.value.id === id);
    const entry = entries[index];
    const { value } = entry;
    if ("key" in entry) {
        const field = { key: entry.key, ...pickFieldSettings(readHomeShape(content.schema, ownHome)) };
        return { value, name: field.label ?? buildLabel(entry, index), field, shape, reach };
    }
    if (value.kind === "group" || value.kind === "list") {
        return { value, name: buildLabel(entry, index, findItemName(content, parent.id)), shape, reach };
    }
    return { value, name: `Item ${index + 1}`, shape, reach }; // its row shows only the number
}

function findItemName(content: Content, listId: number): string | undefined {
    const home = findShapeHome(content, listId);
    const { schema } = content;
    return home && findItemTemplate(schema.templates, readHomeShape(schema, home))?.name;
}

function findReach({ schema }: Content, home: ShapeHome, template: Template | undefined): string | undefined {
    const owner = schema.templates.find(({ key }) => key === home.templateKey) ?? template;
    if (owner !== undefined) {
        return `Applies to every ${owner.name}`;
    }
    return isSharedHome(home) ? "Applies to every item" : undefined;
}
