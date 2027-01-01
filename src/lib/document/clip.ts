import type { JastriDocument } from "./document";
import { changeFieldSettings, copyItemShapes, findParent, findValue, resolveShape } from "./edits";
import { JsonError, readJson, writeJson } from "./json";
import { EMPTY_SCHEMA } from "./schema";
import type { Schema } from "./schema";
import { dropFieldSettings, isEmptyShape, pickFieldSettings } from "./shape";
import type { Shape } from "./shape";
import { findHomeValues, findOwnHome, readHomeShape, writeHomeShape } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { deleteTemplate, linkCopy } from "./template-edits";
import type { Template } from "./template";
import { copyValue } from "./value";
import type { JsonValue } from "./value";

const STARTS_WITH_KEY = /^\s*"(?:[^"\\]|\\.)*"\s*:/;
const ENDS_IN_LINE_COMMENT = /\/\/[^\n]*$/; // or in an address, a line break does no harm there

/** A value that was cut or copied, ready to paste. */
export interface Clip {
    readonly value: JsonValue;
    /** Key of the field it was in. Undefined for an item and for the root. */
    readonly key?: string;
    /** Whether only the fields or items of the value are to paste, as their text had no brackets around them. */
    readonly isPiece?: boolean;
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
    // an item follows the template of its list
    const rootShape = isTemplateItem(home) ? { templateKey: home.templateKey } : readHomeShape(schema, home);
    return { value, key: findKey(root, id), schema: { ...schema, rootShape } };
}

/**
 * Clip of JSON from outside Jastri. It may be a piece of a file, such as `"port": 80, "host": "x"`.
 *
 * @param text - Text to read.
 * @returns Clip without a key or settings.
 * @throws JsonError for text that is neither JSON nor some fields or items of it.
 */
export function readClip(text: string): Clip {
    // a line comment would hide the closing bracket
    const end = ENDS_IN_LINE_COMMENT.test(text) ? "\n" : "";
    if (STARTS_WITH_KEY.test(text)) {
        return { value: readJson(`{${text}${end}}`).root, isPiece: true, schema: EMPTY_SCHEMA };
    }
    try {
        return { value: readJson(text).root, schema: EMPTY_SCHEMA };
    } catch (error) {
        const items = readItems(`[${text}${end}]`);
        if (items === undefined) {
            throw error;
        }
        return { value: items, isPiece: true, schema: EMPTY_SCHEMA };
    }
}

// undefined for text that is not JSON, and for a list without items
function readItems(text: string): JsonValue | undefined {
    try {
        const { root } = readJson(text);
        return root.kind === "list" && root.items.length > 0 ? root : undefined;
    } catch (error) {
        if (error instanceof JsonError) {
            return undefined;
        }
        throw error;
    }
}

/**
 * Clips to paste one after another for one clip.
 *
 * @param clip - Clip to split.
 * @param containerKind - Kind of the value that they are pasted into.
 * @returns One for each field in an object and for each item in a list. The clip alone when it is no piece, or a piece
 * of the other kind, which then keeps its brackets.
 */
export function splitClip(clip: Clip, containerKind: "object" | "list"): readonly Clip[] {
    const { value, isPiece, schema } = clip;
    if (!isPiece || value.kind !== containerKind) {
        return [clip];
    }
    if (value.kind === "object") {
        return value.fields.map((field) => ({ value: field.value, key: field.key, schema }));
    }
    return value.items.map((item) => ({ value: item.value, schema }));
}

/**
 * Text of a clip for other programs.
 *
 * @param clip - Clip to write.
 * @param indentation - Text of one level.
 * @returns JSON of the value without its comments. With a key, it reads as in an object: `"port": 80`.
 */
export function writeClip({ value, key }: Clip, indentation: string): string {
    const before = key === undefined ? "" : `${JSON.stringify(key)}: `;
    return writeJson({ before, root: copyValue(value), after: "", indentation, lineEnding: "\n" });
}

/**
 * Document with the settings of a clip given to its pasted value. No value changes.
 * Settings that the place shares with other values stay. A template of another file is left out, its settings are not.
 * An item gets no settings of a field. A list with an item type keeps it, such as Text for a pasted Colour.
 *
 * @param document - Document to edit. It holds the pasted value already.
 * @param valueId - Id of the pasted value.
 * @param clip - Clip that the value was copied from.
 * @returns New document, or the same document without settings to give and when no value has the id.
 */
export function applyClipSettings(document: JastriDocument, valueId: number, clip: Clip): JastriDocument {
    const value = clip.schema === EMPTY_SCHEMA ? undefined : findValue(document.root, valueId);
    if (value === undefined) {
        return document;
    }
    const { rootShape, itemShapes } = dropForeignTemplates(document, clip);
    const isField = findKey(document.root, valueId) !== undefined;
    const pasted = giveShape(document, valueId, isField ? rootShape : dropFieldSettings(rootShape));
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

// undefined for an item and for the root
function findKey(root: JsonValue, valueId: number): string | undefined {
    const parent = findParent(root, valueId);
    return parent?.kind === "object" ? parent.fields.find(({ value }) => value.id === valueId)?.key : undefined;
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
        const linked = linkCopy(document, valueId, template);
        return linked === document ? document : changeFieldSettings(linked, valueId, pickFieldSettings(shape));
    }
    const home = findOwnHome(document, valueId);
    if (home === undefined || isEmptyShape(shape) || isTemplateItem(home)) {
        return document;
    }
    const parent = findParent(document.root, valueId);
    const itemKind = parent?.kind === "list" ? resolveShape(document, parent.id).itemKind : undefined;
    if (shape.textType !== undefined && itemKind !== undefined && itemKind !== "mixed") {
        return document;
    }
    const isTaken = !isEmptyShape(readHomeShape(document.schema, home)) || findHomeValues(document, home).length > 1;
    return isTaken ? document : writeHomeShape(document, home, shape);
}

// whether the value follows a template through its list
function isTemplateItem({ templateKey, place }: ShapeHome): boolean {
    return templateKey !== undefined && place.length === 0;
}
