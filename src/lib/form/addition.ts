import { applyClipSettings } from "../document/clip";
import type { Clip } from "../document/clip";
import type { JastriDocument } from "../document/document";
import { addFields, addItems, copyShape, resolveShape } from "../document/edits";
import type { Edit } from "../document/edits";
import { renewIdentifiers } from "../document/identifiers";
import type { Template } from "../document/template";
import { linkCopy } from "../document/template-edits";
import { copyValue } from "../document/value";
import type { Entry, Field, JsonValue, ListValue, ObjectValue } from "../document/value";
import { findEntryTemplate, findEntryType } from "./entry-settings";
import type { EntryHolder } from "./entry-settings";
import { buildNewName, buildNewNames } from "./field-name";
import { buildFirstValue, setFieldType } from "./field-types";
import type { FieldType } from "./field-types";
import { startItemType } from "./item-type";
import type { ItemType } from "./item-type";

/** Values to add to an object or list, with their settings. */
export interface Addition {
    /** At least one. The keys have no meaning in a list. */
    readonly fields: readonly Field[];
    /** Gives the values their settings, once they are in the document. */
    readonly setSettings: Edit;
}

/**
 * New value to fill in.
 *
 * @param holder - Object or list to add to.
 * @param type - Type of the value, or the template to copy.
 * @param index - Place of the value, from 0.
 * @param itemType - Item type for the list to add to, which has none yet. Undefined for any other list and for an object.
 * @returns Addition of one value. In a mixed list it gets the settings of the item above it when that has the same type.
 * The first one gets those of the item below.
 */
export function buildAddition(
    holder: EntryHolder,
    type: FieldType | Template,
    index: number,
    itemType?: ItemType,
): Addition {
    const { container, listType } = holder;
    if (typeof type !== "string") {
        const copy = copyValue(type.value);
        return makeAddition(container, copy, undefined, (document) => {
            return linkCopy(startList(document, container.id, itemType), copy.id, type);
        });
    }
    const value = buildFirstValue(type);
    const isMixed = container.kind === "list" && listType === "mixed";
    const neighbor = isMixed ? container.items.at(Math.max(0, index - 1)) : undefined;
    const isSameAsNeighbor =
        neighbor !== undefined &&
        findEntryType(holder, neighbor) === type &&
        findEntryTemplate(holder, neighbor) === undefined;
    return makeAddition(container, value, undefined, (document) => {
        if (isSameAsNeighbor) {
            return copyShape(document, neighbor.value.id, value.id);
        }
        return setFieldType(startList(document, container.id, itemType), value.id, type);
    });
}

function startList(document: JastriDocument, listId: number, itemType: ItemType | undefined): JastriDocument {
    return itemType === undefined ? document : startItemType(document, listId, itemType);
}

/**
 * Copy of an entry, for the same object or list.
 *
 * @param container - Object or list that holds the entry.
 * @param entry - Entry to copy.
 * @returns Addition of one value with the settings of the entry. Its key has a number, as no two fields share one. Every
 * ID in it is new.
 */
export function buildDuplicate(container: ObjectValue | ListValue, entry: Entry): Addition {
    const value = copyValue(entry.value);
    const key = "key" in entry ? entry.key : undefined;
    return makeAddition(container, value, key, (document) => {
        return renewIdentifiers(copyShape(document, entry.value.id, value.id), value.id);
    });
}

/**
 * Values of some clips.
 *
 * @param container - Object or list to paste into.
 * @param clips - Clips to paste, in order.
 * @returns Addition of one value for each clip.
 */
export function buildPasted(container: ObjectValue | ListValue, clips: readonly Clip[]): Addition {
    const keys = clips.map(({ key }) => key ?? "new_field");
    const names = container.kind === "object" ? buildNewNames(container, keys) : keys;
    const fields = clips.map(({ value }, index): Field => ({ key: names[index], value: copyValue(value) }));
    const setSettings = (document: JastriDocument): JastriDocument => {
        return fields.reduce((edited, { value }, index) => applyClipSettings(edited, value.id, clips[index]), document);
    };
    return { fields, setSettings };
}

/**
 * Document with an addition put into an object or list.
 *
 * @param document - Document to edit.
 * @param container - Object or list to add to.
 * @param index - Place of the first value, from 0.
 * @param addition - Values to add.
 * @returns New document.
 */
export function applyAddition(
    document: JastriDocument,
    container: ObjectValue | ListValue,
    index: number,
    { fields, setSettings }: Addition,
): JastriDocument {
    if (container.kind === "object") {
        return setSettings(addFields(document, container.id, index, fields));
    }
    const values = fields.map(({ value }) => value);
    return setSettings(addItems(document, container.id, index, values));
}

/**
 * Value that the user fills in first after adding one.
 *
 * @param document - Document that holds the new value.
 * @param value - The new value.
 * @returns Id of its first field that is no ID, since an ID is filled in already. Id of the value itself when it has no
 * fields.
 */
export function findStartId(document: JastriDocument, value: JsonValue): number {
    if (value.kind !== "object" || value.fields.length === 0) {
        return value.id;
    }
    const ids = value.fields.map((field) => field.value.id);
    return ids.find((id) => resolveShape(document, id).textType !== "identifier") ?? ids[0];
}

function makeAddition(
    container: ObjectValue | ListValue,
    value: JsonValue,
    wantedKey: string | undefined,
    setSettings: Edit,
): Addition {
    const key = container.kind === "object" ? buildNewName(container, wantedKey) : "";
    return { fields: [{ key, value }], setSettings };
}
