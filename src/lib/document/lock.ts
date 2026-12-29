import type { JastriDocument } from "./document";

/**
 * Document with the lock turned on, or off when it is on.
 *
 * @param document - Document to edit.
 * @returns New document.
 */
export function toggleLock(document: JastriDocument): JastriDocument {
    const { schema } = document;
    return { ...document, schema: { ...schema, isLocked: !schema.isLocked } };
}
