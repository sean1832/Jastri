import type { JastriDocument } from "./document";
import type { Edit } from "./edits";
import { findShapeHome } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import type { Template } from "./template";

/**
 * Template as a document of its own, so it is shown and edited like the data. Its root is a new copy of the template
 * with the default values, and the root shape holds the settings that every copy shares.
 *
 * @param document - Document that holds the template.
 * @param template - Template to show.
 * @returns New document with the same templates.
 */
export function buildTemplatePage(document: JastriDocument, template: Template): JastriDocument {
    return { ...document, root: template.value, schema: { ...document.schema, rootShape: template.shape } };
}

/**
 * Home of the settings of a value, which may be on the page of a template.
 *
 * @param document - Document that holds the data and the templates.
 * @param valueId - Id of the value.
 * @param templateKey - Key of the template whose page holds the value. Undefined for a value in the data.
 * @returns Home in the document, undefined for an unknown id.
 */
export function findHomeFromPage(
    document: JastriDocument,
    valueId: number,
    templateKey: string | undefined,
): ShapeHome | undefined {
    const template = document.schema.templates.find(({ key }) => key === templateKey);
    if (template === undefined) {
        return findShapeHome(document, valueId);
    }
    const home = findShapeHome(buildTemplatePage(document, template), valueId);
    // the root shape of a page is the shape of the template
    return home?.templateKey === undefined ? home && { templateKey, place: home.place } : home;
}

/**
 * Document with an edit made to a template through its page. No value of the data changes.
 *
 * @param document - Document that holds the template.
 * @param templateKey - Key of the template.
 * @param edit - Edit of the page.
 * @param start - Document at the start of the visit. It is returned when the edit goes back to it, so that no undo step
 * is left.
 * @returns New document, or the same document when nothing changes, when the template is gone, and when the edit would
 * make an object a list or a list an object.
 */
export function editTemplatePage(
    document: JastriDocument,
    templateKey: string,
    edit: Edit,
    start: JastriDocument = document,
): JastriDocument {
    const template = document.schema.templates.find(({ key }) => key === templateKey);
    if (template === undefined) {
        return document;
    }
    const page = buildTemplatePage(document, template);
    const { root, schema } = edit(page);
    if ((root.kind !== "object" && root.kind !== "list") || root.kind !== template.value.kind) {
        return document;
    }
    const templates = schema.templates.map((other): Template => {
        if (other.key !== templateKey) {
            return other;
        }
        // a copy of the template inside itself changes it directly
        const value = root === template.value ? other.value : root;
        const shape = schema.rootShape === template.shape ? other.shape : schema.rootShape;
        return value === other.value && shape === other.shape ? other : { ...other, value, shape };
    });
    // the page has none of the items of the data, so their settings stay as they are
    const edited = { ...document, schema: { ...document.schema, templates } };
    return [document, start].find((other) => hasSameContent(edited, other)) ?? edited;
}

function hasSameContent(document: JastriDocument, other: JastriDocument): boolean {
    const { templates, rootShape, itemShapes } = document.schema;
    return (
        document.root === other.root &&
        rootShape === other.schema.rootShape &&
        itemShapes === other.schema.itemShapes &&
        templates.length === other.schema.templates.length &&
        templates.every((template, index) => isSameTemplate(template, other.schema.templates[index]))
    );
}

function isSameTemplate(template: Template, other: Template): boolean {
    const { key, name, value, shape } = template;
    return key === other.key && name === other.name && value === other.value && shape === other.shape;
}
