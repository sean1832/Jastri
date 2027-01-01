import type { JastriDocument } from "./document";
import { changeValues } from "./edits";
import { moveFilePath, restyleFilePath } from "./file-path-text";
import type { PathStyle } from "./file-path-text";
import { findHomeValues, findTextsOfType, readHomeShape, writeHomeShape } from "./shape-home";
import { findHomeFromPage } from "./template-page";
import type { Template } from "./template";
import type { JsonValue } from "./value";

/** Document after its file paths were rewritten. */
export interface RewrittenPaths {
    /** The same document when nothing changed. */
    readonly document: JastriDocument;
    /** Number of paths that changed. */
    readonly changedCount: number;
}

/**
 * Document with another style for a field of file paths, and with the paths in it rewritten. A path that has no form in
 * the new style stays, and so does every path while the file was never saved.
 *
 * @param document - Document to edit.
 * @param valueId - Id of the value in the field.
 * @param style - New style.
 * @param folder - Full path of the folder of the JSON file. Null while the file was never saved.
 * @param templateKey - Key of the template whose page holds the value. Undefined for a value in the data.
 * @returns New document, with the number of paths that changed.
 */
export function changePathStyle(
    document: JastriDocument,
    valueId: number,
    { isFullPath }: PathStyle,
    folder: string | null,
    templateKey?: string,
): RewrittenPaths {
    const home = findHomeFromPage(document, valueId, templateKey);
    const oldShape = home && readHomeShape(document.schema, home);
    if (home === undefined || oldShape === undefined || oldShape.isFullPath === isFullPath) {
        return { document, changedCount: 0 };
    }
    const values = findHomeValues(document, home);
    const template = document.schema.templates.find(({ key }) => key === home.templateKey);
    if (template !== undefined) {
        const defaults = { root: template.value, schema: document.schema };
        values.push(...findHomeValues(defaults, { place: home.place }));
    }
    const rewritten = rewriteTexts(document, values, (text) => restyleFilePath(text, folder, { isFullPath }));
    return {
        document: writeHomeShape(rewritten.document, home, { ...oldShape, isFullPath }),
        changedCount: rewritten.changedCount,
    };
}

/**
 * Document whose relative paths lead to the same files from another folder, also those in templates.
 *
 * @param document - Document to edit.
 * @param oldFolder - Full path of the folder that the paths start at.
 * @param newFolder - Full path of the folder that the JSON file moves to.
 * @returns New document, with the number of paths that changed.
 */
export function moveFilePaths(document: JastriDocument, oldFolder: string, newFolder: string): RewrittenPaths {
    const { root, schema } = document;
    const texts = [...findTextsOfType(root, { place: [], base: root }, schema, "filePath")];
    for (const { key, value } of schema.templates) {
        texts.push(...findTextsOfType(value, { templateKey: key, place: [] }, schema, "filePath"));
    }
    const values = texts.map(({ value }) => value);
    return rewriteTexts(document, values, (text) => moveFilePath(text, oldFolder, newFolder));
}

// in the data and in the default values of templates
function rewriteTexts(
    document: JastriDocument,
    values: readonly JsonValue[],
    rewrite: (text: string) => string,
): RewrittenPaths {
    const newTexts = new Map<number, string>();
    for (const value of values) {
        const newText = value.kind === "text" ? rewrite(value.text) : undefined;
        if (value.kind === "text" && newText !== undefined && newText !== value.text) {
            newTexts.set(value.id, newText);
        }
    }
    if (newTexts.size === 0) {
        return { document, changedCount: 0 };
    }
    const ids = new Set(newTexts.keys());
    const change = (value: JsonValue): JsonValue => {
        return { kind: "text", id: value.id, text: newTexts.get(value.id) ?? "" };
    };
    const root = changeValues(document.root, ids, change);
    let schema = document.schema;
    const templates = schema.templates.map((template): Template => {
        const value = changeValues(template.value, ids, change);
        const isChanged = value !== template.value && (value.kind === "object" || value.kind === "list");
        return isChanged ? { ...template, value } : template;
    });
    if (templates.some((template, index) => template !== schema.templates[index])) {
        schema = { ...schema, templates };
    }
    return { document: { ...document, root, schema }, changedCount: newTexts.size };
}
