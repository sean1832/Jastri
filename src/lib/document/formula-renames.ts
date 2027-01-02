import { findFieldReferences, renameKeys } from "../formula/field-path";
import type { FieldPath } from "../formula/field-path";
import { readTokens } from "../formula/tokens";
import type { JastriDocument } from "./document";
import { findLastValue, findStepItem } from "./formula-path";
import { hasFormulas } from "./schema";
import type { Schema } from "./schema";
import type { Shape } from "./shape";
import {
    buildEntryHomes,
    findContentHome,
    getItemsHome,
    nameHome,
    readHomeShape,
    replaceHomeShape,
    writeHomeShape,
} from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { isPrimitive } from "./value";
import type { JsonValue, ObjectValue } from "./value";

/** Formula after a rename of fields that it names. */
export interface RenamedFormula {
    /** Home of the settings of the object that the formula is for. */
    readonly home: ShapeHome;
    /** Key of the field with the formula, from before the rename. */
    readonly key: string;
    /** The same text as before when some objects that share the formula keep the old key. */
    readonly formula: string;
}

/** Formula of the objects that share it, and the keys that it meets there. */
interface SharedFormula {
    readonly home: ShapeHome;
    readonly key: string;
    readonly formula: string;
    readonly paths: readonly FieldPath[];
    /** Keys after the rename, by the path as text. Several when only some of the objects have the new one. */
    readonly newKeys: Map<string, Set<string>>;
    /** Whether it names a field that gets another key. */
    isReached: boolean;
}

interface Search {
    readonly schema: Schema;
    readonly newKeys: ReadonlyMap<number, string>;
    readonly isSplitting: boolean;
    /** By the name of the home of their object. */
    readonly formulas: Map<string, readonly SharedFormula[]>;
}

/** A formula in one of the objects that share it. */
interface FormulaUse {
    readonly formula: SharedFormula;
    readonly object: ObjectValue;
    readonly newKeys: ReadonlyMap<number, string>;
}

/**
 * Formulas that name a renamed field, in its object or in one around it. They follow it into the copy of a template
 * too. A formula gets the new key once no object that shares it has the old one.
 *
 * @param content - Values and settings from before the rename.
 * @param newKeys - New keys, by the id of the value in the field. Those in templates count too.
 * @param isSplitting - Whether each item of a mixed list gets settings of its own, as when one of them is edited.
 * @returns Formulas with their new text.
 */
export function findRenamedFormulas(
    { root, schema }: Content,
    newKeys: ReadonlyMap<number, string>,
    isSplitting: boolean,
): readonly RenamedFormula[] {
    if (newKeys.size === 0 || !hasFormulas(schema)) {
        return [];
    }
    const search: Search = { schema, newKeys, isSplitting, formulas: new Map() };
    addFormulas(root, { place: [], base: root }, search);
    for (const { key, value } of schema.templates) {
        addFormulas(value, { templateKey: key, place: [] }, search);
    }
    const reached = [...search.formulas.values()].flat().filter(({ isReached }) => isReached);
    return reached.map(({ home, key, formula, newKeys: keysByPath }) => {
        const renamed = renameKeys(formula, (path) => {
            const [newKey, ...others] = keysByPath.get(JSON.stringify(path)) ?? [];
            return others.length > 0 ? undefined : newKey;
        });
        return { home, key, formula: renamed };
    });
}

/**
 * Document with the new text of some formulas. One whose field is gone is left out.
 *
 * @param document - Document to edit.
 * @param renamedFormulas - Formulas from `findRenamedFormulas`.
 * @returns New document, or the same document when each formula has its text already.
 */
export function putRenamedFormulas(
    document: JastriDocument,
    renamedFormulas: readonly RenamedFormula[],
): JastriDocument {
    let changed = document;
    for (const renamed of renamedFormulas) {
        const shape = readHomeShape(changed.schema, renamed.home);
        changed = writeHomeShape(changed, renamed.home, changeFormula(shape, renamed));
    }
    return changed;
}

/**
 * Schema with the new text of some formulas. No list becomes a mixed list.
 *
 * @param schema - Schema to change.
 * @param renamedFormulas - Formulas from `findRenamedFormulas`, found without splitting mixed lists.
 * @returns New schema, or the same one without any formula.
 */
export function renameSchemaFormulas(schema: Schema, renamedFormulas: readonly RenamedFormula[]): Schema {
    let changed = schema;
    for (const renamed of renamedFormulas) {
        const shape = readHomeShape(changed, renamed.home);
        changed = replaceHomeShape(changed, renamed.home, changeFormula(shape, renamed));
    }
    return changed;
}

function changeFormula(objectShape: Shape, { key, formula }: RenamedFormula): Shape {
    const shape = objectShape.fields?.get(key);
    if (shape?.formula === undefined || shape.formula === formula) {
        return objectShape;
    }
    return { ...objectShape, fields: new Map(objectShape.fields).set(key, { ...shape, formula }) };
}

function addFormulas(value: JsonValue, home: ShapeHome, search: Search): void {
    if (isPrimitive(value)) {
        return;
    }
    const { schema, isSplitting } = search;
    const contentHome = findContentHome(schema, home, value);
    const findHome = buildEntryHomes(schema, contentHome, value);
    if (value.kind === "list") {
        for (const item of value.items) {
            const itemHome = findHome(item);
            const isSharing = itemHome.mixedItem !== undefined && !schema.itemShapes.has(item.value.id);
            addFormulas(item.value, isSharing && !isSplitting ? getItemsHome(contentHome) : itemHome, search);
        }
        return;
    }
    for (const formula of findSharedFormulas(contentHome, search)) {
        for (const path of formula.paths) {
            followPath(value, path, 0, { formula, object: value, newKeys: search.newKeys });
        }
    }
    for (const field of value.fields) {
        addFormulas(field.value, findHome(field), search);
    }
}

function findSharedFormulas(home: ShapeHome, { schema, formulas }: Search): readonly SharedFormula[] {
    const fields = [...(readHomeShape(schema, home).fields ?? [])].filter(([, shape]) => shape.formula !== undefined);
    if (fields.length === 0) {
        return [];
    }
    const homeName = nameHome(home);
    const known = formulas.get(homeName);
    if (known !== undefined) {
        return known;
    }
    const found = fields.map(([key, { formula = "" }]): SharedFormula => {
        const paths = findFieldReferences(readTokens(formula), key).map(({ path }) => path);
        return { home, key, formula, paths, newKeys: new Map(), isReached: false };
    });
    formulas.set(homeName, found);
    return found;
}

// the steps before `depth` lead to the value. A list on the way takes none, as the next one is for all its items
function followPath(value: JsonValue | undefined, path: FieldPath, depth: number, use: FormulaUse): void {
    if (depth === path.length) {
        return;
    }
    const key = path[depth];
    if (value?.kind === "list") {
        const named =
            typeof key === "string" ? undefined : findStepItem(value, key, (own) => findLastValue(use.object, own));
        const nextDepth = typeof key === "string" ? depth : depth + 1;
        for (const item of named === undefined ? value.items : [named]) {
            followPath(item.value, path, nextDepth, use); // of a lookup that finds no single item, all of them
        }
    }
    if (value?.kind !== "object" || typeof key !== "string") {
        return;
    }
    const { formula, newKeys } = use;
    const fields = value.fields.filter((field) => field.key === key); // a file may repeat a key
    const step = JSON.stringify(path.slice(0, depth + 1));
    const stepKeys = formula.newKeys.get(step) ?? new Set();
    formula.newKeys.set(step, stepKeys);
    for (const { value: fieldValue } of fields) {
        stepKeys.add(newKeys.get(fieldValue.id) ?? key);
        formula.isReached ||= newKeys.has(fieldValue.id);
    }
    followPath(fields.at(-1)?.value, path, depth + 1, use);
}
