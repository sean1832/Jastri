import { calculate } from "./calculation";
import type { FieldValue, FindFieldValue, FormulaMistakes, FormulaResult, ResultKind } from "./calculation";
import { FormulaError } from "./formula-error";
import { groupKeys } from "./key-groups";
import { readSyntaxTree } from "./syntax-tree";
import type { FormulaNode } from "./syntax-tree";
import { SELF_WORD } from "./tokens";
import type { FieldPath } from "./tokens";

/** Formula of one field, ready to calculate. */
export interface Formula {
    /** Key of the field that holds the result. */
    readonly key: string;
    /** Fields that the formula uses. Empty for one that cannot be read. */
    readonly usedPaths: readonly FieldPath[];
    /** Keys of the fields of its object that the formula uses or looks into. */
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
 * @param resultKind - What the field takes. Undefined when that is not known.
 * @returns Result, or the mistakes.
 */
export function calculateFormula(formula: Formula, findValue: FindFieldValue, resultKind?: ResultKind): FormulaResult {
    const { content } = formula;
    if (content.kind === "mistakes") {
        return content;
    }
    const ownValue: FieldValue = {
        kind: "unusable",
        message: `'${SELF_WORD}' must not be used in a saved formula.`,
    };
    return calculate(content, (key) => findCircle(formula, key) ?? findValue(key), ownValue, resultKind);
}

/**
 * Result of a formula that uses its own field, from the value that is in the field now. Calculated again, it gives
 * another one.
 *
 * @param formula - Formula to calculate.
 * @param findValue - Gives the fields of its object, that of the result too.
 * @param resultKind - What the field takes. Undefined when that is not known.
 * @returns Result, or the mistakes. Undefined for a formula that does not use its own field.
 */
export function calculateFromItself(
    formula: Formula,
    findValue: FindFieldValue,
    resultKind?: ResultKind,
): FormulaResult | undefined {
    const { key, usedKeys, content } = formula;
    return content.kind === "mistakes" || !usedKeys.has(key)
        ? undefined
        : calculate(content, findValue, findValue(key), resultKind);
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

/**
 * Whether a formula is for a boolean, as far as it tells without the values.
 *
 * @param text - Formula as typed.
 * @returns Whether it gives true or false. False for a formula that cannot be read, and for one that is only a field.
 */
export function isForBoolean(text: string): boolean {
    const content = readFormulaText(text);
    return content.kind !== "mistakes" && givesBoolean(content);
}

function givesBoolean(node: FormulaNode): boolean {
    if (node.kind === "if") {
        const results = [...node.cases.map(({ result }) => result), ...(node.otherwise ? [node.otherwise] : [])];
        return results.some(givesBoolean);
    }
    return ["boolean", "comparison", "logic", "not"].includes(node.kind);
}

function readFormula(key: string, text: string): Formula {
    const content = readFormulaText(text);
    const usedPaths: FieldPath[] = [];
    if (content.kind !== "mistakes") {
        addUsedPaths(content, key, usedPaths);
    }
    const usedKeys = new Set(usedPaths.map(([usedKey]) => usedKey)); // an object never uses what is around it
    return { key, usedPaths, usedKeys, circularKeys: new Set(), content }; // the circles are known once all are read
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

function addUsedPaths(node: FormulaNode, ownKey: string, usedPaths: FieldPath[]): void {
    switch (node.kind) {
        case "number":
        case "boolean":
        case "text":
            break;
        case "field":
            usedPaths.push(node.path);
            break;
        case "self":
            usedPaths.push([ownKey]);
            break;
        case "negation":
        case "not":
            addUsedPaths(node.part, ownKey, usedPaths);
            break;
        case "arithmetic":
        case "comparison":
        case "logic":
            addUsedPaths(node.left, ownKey, usedPaths);
            addUsedPaths(node.right, ownKey, usedPaths);
            break;
        case "if":
            for (const { condition, result } of node.cases) {
                addUsedPaths(condition, ownKey, usedPaths);
                addUsedPaths(result, ownKey, usedPaths);
            }
            if (node.otherwise !== undefined) {
                addUsedPaths(node.otherwise, ownKey, usedPaths);
            }
            break;
        case "call":
            for (const part of node.arguments) {
                addUsedPaths(part, ownKey, usedPaths);
            }
            break;
        default:
            node satisfies never;
    }
}
