import type { JastriDocument } from "./document";
import { copyItemShapes, findParent, findValue } from "./edits";
import { writeJson } from "./json";
import { EMPTY_SCHEMA } from "./schema";
import type { Schema } from "./schema";
import { isEmptyShape } from "./shape";
import type { Shape } from "./shape";
import { findHomeValues, findOwnHome, readHomeShape, writeHomeShape } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { deleteTemplate, linkCopy } from "./template-edits";
import type { Template } from "./template";
import { copyValue } from "./value";
import type { JsonValue } from "./value";

/** A value that was cut or copied, ready to paste. */
export interface Clip {
    readonly value: JsonValue;
    /** Key of the field it was in. Undefined for an item and for the root. */
    readonly key?: string;
    /** The root shape holds the settings of the value. The templates are those of its file. */
    readonly schema: Schema;
}

/**
 * Clip of a value in a document.
 *
 * @param content - Values and settings.
 * @param id - Id of the value.
 * @returns Clip, undefined for an unknown id.
 */
export function buildClip(content: Content, id: number): Clip | undefined {
    const { root, schema } = content;
    const value = findValue(root, id);
    const home = findOwnHome(content, id);
    if (value === undefined || home === undefined) {
        return undefined;
    }
    const parent = findParent(root, id);
    const field = parent?.kind === "group" ? parent.fields.find((other) => other.value.id === id) : undefined;
    // an item follows the template of its list
    const rootShape = isTemplateItem(home) ? { templateKey: home.templateKey } : readHomeShape(schema, home);
    return { value, key: field?.key, schema: { ...schema, rootShape } };
}

/**
 * Clip of a value from outside Jastri.
 *
 * @param value - Value to paste.
 * @returns Clip without a key or settings.
 */
export function buildPlainClip(value: JsonValue): Clip {
    return { value, schema: EMPTY_SCHEMA };
}

/**
 * Text of a clip for other programs.
 *
 * @param clip - Clip to write.
 * @param indentation - Text of one level.
 * @returns JSON of the value without its key and comments.
 */
export function writeClip({ value }: Clip, indentation: string): string {
    return writeJson({ before: "", root: copyValue(value), after: "", indentation, lineEnding: "\n" });
}

/**
 * Document with the settings of a clip given to its pasted value. No value changes.
 * Settings that the place shares with other values stay. A template of another file is left out, its settings are not.
 *
 * @param document - Document to edit. It holds the pasted value already.
 * @param valueId - Id of the pasted value.
 * @param clip - Clip that the value was copied from.
 * @returns New document, or the same document without settings to give and when no value has the id.
 */
export function applyClipSettings(document: JastriDocument, valueId: number, clip: Clip): JastriDocument {
    const value = findValue(document.root, valueId);
    if (value === undefined) {
        return document;
    }
    const { rootShape, itemShapes } = dropForeignTemplates(document, clip);
    const pasted = giveShape(document, valueId, rootShape);
    if (itemShapes.size === 0) {
        return pasted;
    }
    const newShapes = new Map<number, Shape>();
    copyItemShapes(clip.value, value, itemShapes, newShapes);
    const newItemShapes = new Map(pasted.schema.itemShapes);
    for (const [id, shape] of newShapes) {
        // a list inside may have become one of one type, as its place had settings
        if (findOwnHome(pasted, id)?.mixedItem?.id === id) {
            newItemShapes.set(id, shape);
        }
    }
    return { ...pasted, schema: { ...pasted.schema, itemShapes: newItemShapes } };
}

function dropForeignTemplates(document: JastriDocument, { value, schema }: Clip): Schema {
    let source: JastriDocument = { ...document, root: value, schema };
    for (const template of schema.templates) {
        if (!document.schema.templates.some((other) => isSameTemplate(template, other))) {
            source = deleteTemplate(source, template.key);
        }
    }
    return source.schema;
}

// two files may each have a template with the key "Dish", but no two values share an id
function isSameTemplate(template: Template, other: Template): boolean {
    return template.key === other.key && template.value.id === other.value.id;
}

function giveShape(document: JastriDocument, valueId: number, shape: Shape): JastriDocument {
    const template = document.schema.templates.find(({ key }) => key === shape.templateKey);
    if (template !== undefined) {
        return linkCopy(document, valueId, template);
    }
    const home = findOwnHome(document, valueId);
    if (home === undefined || isEmptyShape(shape) || isTemplateItem(home)) {
        return document;
    }
    const isTaken = !isEmptyShape(readHomeShape(document.schema, home)) || findHomeValues(document, home).length > 1;
    return isTaken ? document : writeHomeShape(document, home, shape);
}

// whether the value follows a template through its list
function isTemplateItem({ templateKey, place }: ShapeHome): boolean {
    return templateKey !== undefined && place.length === 0;
}
