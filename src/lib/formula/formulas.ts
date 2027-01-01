import { calculate } from "./calculation";
import type { FieldValue, FindFieldValue, FormulaMistakes, FormulaResult } from "./calculation";
import { FormulaError } from "./formula-error";
import { groupKeys } from "./key-groups";
import { readSyntaxTree } from "./syntax-tree";
import type { FormulaNode } from "./syntax-tree";

/** Formula of one field, ready to calculate. */
export interface Formula {
    /** Key of the field that holds the result. */
    readonly key: string;
    /** Keys of the fields that the formula uses. Empty for one that cannot be read. */
    readonly usedKeys: ReadonlySet<string>;
    /** Keys that the formula uses and that use its result themselves, directly or through others. */
    readonly circularKeys: ReadonlySet<string>;
    readonly content: FormulaNode | FormulaMistakes;
}

/**
 * Formulas of the fields of one object, each after the ones that it uses. Calculated in this order, each is needed once.
 *
 * @param texts - Formulas as typed, by the key of the field that holds the result.
 * @returns Formulas. Those that use each other in a circle know which keys make it.
 */
export function readFormulas(texts: ReadonlyMap<string, string>): readonly Formula[] {
    const formulas = new Map<string, Formula>();
    for (const [key, text] of texts) {
        formulas.set(key, readFormula(key, text));
    }
    const usedKeys = new Map([...formulas].map(([key, formula]) => [key, formula.usedKeys]));
    return groupKeys(usedKeys).flatMap((group) => {
        const members = new Set(group);
        return group.flatMap((key) => {
            const formula = formulas.get(key);
            if (formula === undefined) {
                return [];
            }
            // the group of a formula in no circle is the formula alone
            const circularKeys = new Set([...formula.usedKeys].filter((used) => members.has(used)));
            return [{ ...formula, circularKeys }];
        });
    });
}

/**
 * Result of a formula with the current values of the fields.
 *
 * @param formula - Formula to calculate.
 * @param findValue - Gives the fields of its object.
 * @returns Result, or the mistakes.
 */
export function calculateFormula(formula: Formula, findValue: FindFieldValue): FormulaResult {
    const { content } = formula;
    if (content.kind === "mistakes") {
        return content;
    }
    return calculate(content, (key) => findCircle(formula, key) ?? findValue(key));
}

/**
 * Parts of a formula in the order of their calculation.
 *
 * @param text - Formula as typed.
 * @returns Node of the whole formula, or the mistake of one that cannot be read.
 */
export function readFormulaText(text: string): FormulaNode | FormulaMistakes {
    try {
        return readSyntaxTree(text);
    } catch (error) {
        if (error instanceof FormulaError) {
            const { message, span } = error;
            return { kind: "mistakes", mistakes: [{ message, span }] };
        }
        throw error;
    }
}

/**
 * Keys whose formulas use a field, directly or through others. A formula that names one of them makes a circle.
 *
 * @param formulas - Formulas of one object.
 * @param key - Key of the field.
 * @returns Keys, that of the field included.
 */
export function findDependentKeys(formulas: readonly Formula[], key: string): ReadonlySet<string> {
    const keysByUsedKey = new Map<string, string[]>();
    for (const formula of formulas) {
        for (const usedKey of formula.usedKeys) {
            const keys = keysByUsedKey.get(usedKey) ?? [];
            keys.push(formula.key);
            keysByUsedKey.set(usedKey, keys);
        }
    }
    const dependentKeys = new Set([key]);
    for (const dependent of dependentKeys) {
        for (const next of keysByUsedKey.get(dependent) ?? []) {
            dependentKeys.add(next); // a set goes on with what is added during the loop
        }
    }
    return dependentKeys;
}

function readFormula(key: string, text: string): Formula {
    const content = readFormulaText(text);
    const usedKeys = new Set<string>();
    if (content.kind !== "mistakes") {
        addUsedKeys(content, usedKeys);
    }
    return { key, usedKeys, circularKeys: new Set(), content }; // the circles are known once all formulas are read
}

function findCircle({ key: resultKey, circularKeys }: Formula, key: string): FieldValue | undefined {
    if (key === resultKey) {
        return { kind: "unusable", message: `'${key}' must not be used in its own formula.` };
    }
    if (circularKeys.has(key)) {
        return { kind: "unusable", message: `'${key}' must not be used, as it depends on '${resultKey}'.` };
    }
    return undefined;
}

function addUsedKeys(node: FormulaNode, usedKeys: Set<string>): void {
    switch (node.kind) {
        case "number":
            break;
        case "field":
            usedKeys.add(node.key);
            break;
        case "negation":
            addUsedKeys(node.part, usedKeys);
            break;
        case "arithmetic":
            addUsedKeys(node.left, usedKeys);
            addUsedKeys(node.right, usedKeys);
            break;
        case "call":
            for (const part of node.arguments) {
                addUsedKeys(part, usedKeys);
            }
            break;
        default:
            node satisfies never;
    }
}
