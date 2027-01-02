import { checkItemKind, checkRequired, checkValue, findRepeatedIds, findRepeatedValueIds } from "./checks";
import type { Problem } from "./checks";
import { resolveItemKind } from "./item-kind";
import { findResultProblems, findTemplateObject } from "./results";
import { buildEntryHomes, findContentHome, readHomeShape } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { resolveItemShape } from "./template";
import type { JsonValue } from "./value";

/** A problem and where it is. */
export interface FoundProblem {
    /** One sentence for the user. */
    readonly message: string;
    /** Id of the value. Undefined for a field that its object lacks. */
    readonly valueId?: number;
    /** Whether the key of the field is wrong, not its value. */
    readonly isKeyProblem?: boolean;
    /** Whether another item of the list has the same value in this field. */
    readonly isRepeatedValue?: boolean;
    /** Key of the field that the object lacks. Undefined for a value in the file. */
    readonly missingKey?: string;
    /** Whether the text of the file is not JSON. The problem then belongs to a line of the text, not to a value. */
    readonly isTextProblem?: boolean;
    /** Ids of the objects and lists around it, the root first. Empty for the root itself. */
    readonly containerIds: readonly number[];
}

/** The problems of a document, with the document that they were found in. */
export interface ProblemList {
    readonly content: Content;
    /** In file order. One about the text comes first. */
    readonly problems: readonly FoundProblem[];
}

const NO_IDS: ReadonlySet<number> = new Set();

/**
 * Every problem of a document.
 *
 * @param content - Values and settings.
 * @returns Problems in file order. The fields that an object lacks come after those it has.
 */
export function findProblems(content: Content): FoundProblem[] {
    const { root, schema } = content;
    const problems: FoundProblem[] = [];
    addFound(problems, checkValue(root, schema.rootShape, "Value"), { valueId: root.id, containerIds: [] });
    addProblems(content, root, { place: [], base: root }, [], NO_IDS, problems);
    return problems;
}

function addProblems(
    content: Content,
    container: JsonValue,
    home: ShapeHome,
    outerIds: readonly number[],
    repeatedValueIds: ReadonlySet<number>, // for the fields of an item
    problems: FoundProblem[],
): void {
    if (container.kind !== "object" && container.kind !== "list") {
        return;
    }
    const { schema } = content;
    const contentHome = findContentHome(schema, home, container);
    const containerShape = readHomeShape(schema, contentHome);
    const findHome = buildEntryHomes(schema, contentHome, container);
    const containerIds = [...outerIds, container.id];

    if (container.kind === "list") {
        const isMixed = resolveItemKind(container, containerShape, schema.templates) === "mixed";
        const itemShape = resolveItemShape(schema.templates, containerShape);
        const repeatedIdsInItems = isMixed ? NO_IDS : findRepeatedValueIds(container.items, itemShape);
        for (const item of container.items) {
            const { value } = item;
            const label = "Item"; // its path has the number
            const itemHome = findHome(item);
            const problem =
                checkItemKind(value, containerShape, schema.templates, label) ??
                checkValue(value, readHomeShape(schema, itemHome), label);
            addFound(problems, problem, { valueId: value.id, containerIds });
            addProblems(content, value, itemHome, containerIds, repeatedIdsInItems, problems);
        }
        return;
    }

    const repeatedIds = findRepeatedIds(container);
    const templateObject = findTemplateObject(schema, contentHome);
    const { templates } = schema;
    const resultProblems = findResultProblems(container, { shape: containerShape, templateObject, templates });
    const keys = new Set<string>();
    for (const field of container.fields) {
        const { key, value } = field;
        const label = buildKeyLabel(key);
        const repeat = repeatedIds.has(value.id) ? { message: `${label} must be unique in its object.` } : null;
        addFound(problems, repeat, { valueId: value.id, isKeyProblem: true, containerIds });
        keys.add(key);
        const fieldHome = findHome(field);
        const problem = resultProblems.get(key) ?? checkValue(value, readHomeShape(schema, fieldHome), label);
        addFound(problems, problem, { valueId: value.id, containerIds });
        if (problem === null && repeatedValueIds.has(value.id)) {
            const message = `${label} must be unique in its list.`;
            problems.push({ message, valueId: value.id, isRepeatedValue: true, containerIds });
        }
        addProblems(content, value, fieldHome, containerIds, NO_IDS, problems);
    }
    for (const [key, shape] of containerShape.fields ?? []) {
        if (keys.has(key)) {
            continue;
        }
        const problem = resultProblems.get(key) ?? checkRequired(undefined, shape, buildKeyLabel(key));
        addFound(problems, problem, { missingKey: key, containerIds });
    }
}

function addFound(problems: FoundProblem[], problem: Problem | null, place: Omit<FoundProblem, "message">): void {
    if (problem !== null) {
        problems.push({ message: problem.message, ...place });
    }
}

// JSON allows an empty key
function buildKeyLabel(key: string): string {
    return key === "" ? '""' : key;
}
