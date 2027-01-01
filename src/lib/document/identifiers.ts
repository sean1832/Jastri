import type { JastriDocument } from "./document";
import { changeValues, findValue } from "./edits";
import { buildIdentifier, rewriteIdentifier } from "./identifier-text";
import type { IdentifierStyle } from "./identifier-text";
import { findHomeValues, findOwnHome, findTextsOfType, readHomeShape, writeHomeShape } from "./shape-home";
import { findHomeFromPage } from "./template-page";
import type { JsonValue, TextValue } from "./value";

/** Document after the style of an ID field changed. */
export interface RestyledDocument {
    /** The same document when the field has the style already. */
    readonly document: JastriDocument;
    /** Number of IDs that changed. */
    readonly changedCount: number;
    /** Number of other texts that held one of those IDs, and changed with it. */
    readonly linkCount: number;
}

/**
 * Document with another style for an ID field, and with the IDs in it rewritten. Every text of the file that holds one
 * of the old IDs gets the new one, so links between objects stay. A text that is no ID stays.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param style - New style.
 * @param templateKey - Key of the template whose page holds the value. Undefined for a value in the data.
 * @returns New document, with the number of texts that changed.
 */
export function changeIdentifierStyle(
    document: JastriDocument,
    valueId: number,
    { identifierFormat, isCompact }: IdentifierStyle,
    templateKey?: string,
): RestyledDocument {
    const home = findHomeFromPage(document, valueId, templateKey);
    const oldShape = home === undefined ? undefined : readHomeShape(document.schema, home);
    const isSame = oldShape?.identifierFormat === identifierFormat && oldShape?.isCompact === isCompact;
    if (home === undefined || oldShape === undefined || isSame) {
        return { document, changedCount: 0, linkCount: 0 };
    }
    const newShape = { ...oldShape, identifierFormat, isCompact };
    const newTexts = new Map<string, string>();
    let changedCount = 0;
    for (const value of findHomeValues(document, home)) {
        if (value.kind !== "text") {
            continue;
        }
        const newText = newTexts.get(value.text) ?? rewriteIdentifier(value.text, oldShape, newShape);
        if (newText !== value.text) {
            newTexts.set(value.text, newText); // a repeated ID stays a repeated one
            changedCount += 1;
        }
    }
    const textIds = new Set<number>();
    addTextIds(document.root, newTexts, textIds);
    const root = changeValues(document.root, textIds, (value) => {
        const newText = value.kind === "text" ? newTexts.get(value.text) : undefined;
        return newText === undefined ? value : { kind: "text", id: value.id, text: newText };
    });
    return {
        document: writeHomeShape({ ...document, root }, home, newShape),
        changedCount,
        linkCount: textIds.size - changedCount,
    };
}

function addTextIds(value: JsonValue, texts: ReadonlyMap<string, string>, ids: Set<number>): void {
    if (value.kind === "text" && texts.has(value.text)) {
        ids.add(value.id);
    }
    if (value.kind !== "object" && value.kind !== "list") {
        return;
    }
    for (const entry of value.kind === "object" ? value.fields : value.items) {
        addTextIds(entry.value, texts, ids);
    }
}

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
    const identifiers = findTextsOfType(value, home, schema, "identifier");
    const replaced = identifiers.filter((identifier) => isReplaced(identifier.value));
    if (replaced.length === 0) {
        return document;
    }
    const styles = new Map(replaced.map((identifier) => [identifier.value.id, identifier.shape]));
    const newRoot = changeValues(root, new Set(styles.keys()), ({ id }) => {
        return { kind: "text", id, text: buildIdentifier(styles.get(id) ?? {}) };
    });
    return { ...document, root: newRoot };
}
