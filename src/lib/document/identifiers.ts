import type { JastriDocument } from "./document";
import { changeValues, findValue } from "./edits";
import type { Schema } from "./schema";
import { buildEntryHomes, findContentHome, findOwnHome, readHomeShape } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import { buildUuid } from "./uuid";
import type { JsonValue, TextValue } from "./value";

/**
 * Document with a new ID in every blank ID field of a value.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value, such as an item that was just added.
 * @returns New document, or the same document when no ID in the value is blank.
 */
export function fillIdentifiers(document: JastriDocument, valueId: number): JastriDocument {
    return replaceIdentifiers(document, valueId, ({ text }) => text === "");
}

/**
 * Document with every ID in a value replaced by a new one. A blank one stays blank.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value, such as a duplicate.
 * @returns New document, or the same document when the value holds no ID.
 */
export function renewIdentifiers(document: JastriDocument, valueId: number): JastriDocument {
    return replaceIdentifiers(document, valueId, ({ text }) => text !== "");
}

function replaceIdentifiers(
    document: JastriDocument,
    valueId: number,
    isReplaced: (identifier: TextValue) => boolean,
): JastriDocument {
    const { root, schema } = document;
    const value = findValue(root, valueId);
    const home = findOwnHome(document, valueId);
    if (value === undefined || home === undefined) {
        return document;
    }
    const identifiers: TextValue[] = [];
    addIdentifiers(value, home, schema, identifiers);
    const replacedIds = new Set(identifiers.filter(isReplaced).map(({ id }) => id));
    if (replacedIds.size === 0) {
        return document;
    }
    const newRoot = changeValues(root, replacedIds, ({ id }) => ({ kind: "text", id, text: buildUuid() }));
    return { ...document, root: newRoot };
}

function addIdentifiers(value: JsonValue, home: ShapeHome, schema: Schema, identifiers: TextValue[]): void {
    if (value.kind === "text" && readHomeShape(schema, home).textType === "identifier") {
        identifiers.push(value);
        return;
    }
    if (value.kind !== "object" && value.kind !== "list") {
        return;
    }
    const findHome = buildEntryHomes(schema, findContentHome(schema, home, value), value);
    for (const entry of value.kind === "object" ? value.fields : value.items) {
        addIdentifiers(entry.value, findHome(entry), schema, identifiers);
    }
}
