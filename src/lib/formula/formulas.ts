import { calculate } from "./calculation";
import type { FindFieldValue } from "./calculation";
import { FormulaError } from "./formula-error";
import type { TokenSpan } from "./formula-error";
import { groupKeys } from "./key-groups";
import { readSyntaxTree } from "./syntax-tree";
import type { FormulaNode } from "./syntax-tree";

/** Why a formula has no result. */
export interface FormulaMistake {
    readonly kind: "mistake";
    /** One sentence for the user. */
    readonly message: string;
    /** Part of the formula with the mistake. Undefined for the whole formula. */
    readonly span?: TokenSpan;
}

/** Result of a formula, or why it has none. */
export type FormulaResult = { readonly kind: "number"; readonly number: number } | FormulaMistake;

/** Formula of one field, ready to calculate. */
export interface Formula {
    /** Key of the field that holds the result. */
    readonly key: string;
    /** Keys of the fields that the formula uses, each with its first place. Empty for one that cannot be read. */
    readonly usedKeys: ReadonlyMap<string, TokenSpan>;
    readonly content: FormulaNode | FormulaMistake;
}

/**
 * Formulas of the fields of one object, each after the ones that it uses. Calculated in this order, each is needed once.
 *
 * @param texts - Formulas as typed, by the key of the field that holds the result.
 * @returns Formulas. Those that use each other in a circle have a mistake.
 */
export function readFormulas(texts: ReadonlyMap<string, string>): readonly Formula[] {
    const formulas = new Map<string, Formula>();
    for (const [key, text] of texts) {
        formulas.set(key, readFormula(key, text));
    }
    const usedKeys = new Map([...formulas].map(([key, formula]) => [key, new Set(formula.usedKeys.keys())]));
    return groupKeys(usedKeys).flatMap((group) => {
        const members = new Set(group);
        return group.flatMap((key) => {
            const formula = formulas.get(key);
            return formula === undefined ? [] : [findCircle(formula, members)];
        });
    });
}

/**
 * Result of a formula with the current values of the fields.
 *
 * @param formula - Formula to calculate.
 * @param findValue - Gives the fields of its object.
 * @returns Result, or the mistake.
 */
export function calculateFormula({ content }: Formula, findValue: FindFieldValue): FormulaResult {
    if (content.kind === "mistake") {
        return content;
    }
    try {
        return { kind: "number", number: calculate(content, findValue) };
    } catch (error) {
        return buildMistake(error);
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
        for (const usedKey of formula.usedKeys.keys()) {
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
    try {
        const content = readSyntaxTree(text);
        const usedKeys = new Map<string, TokenSpan>();
        addUsedKeys(content, usedKeys);
        return { key, usedKeys, content };
    } catch (error) {
        return { key, usedKeys: new Map(), content: buildMistake(error) };
    }
}

// `members` use each other, or are the formula alone
function findCircle(formula: Formula, members: ReadonlySet<string>): Formula {
    const { key, usedKeys } = formula;
    const ownSpan = usedKeys.get(key);
    if (ownSpan !== undefined) {
        const message = "Formula must not use its own result.";
        return { ...formula, content: { kind: "mistake", message, span: ownSpan } };
    }
    const next = [...usedKeys.keys()].find((used) => members.has(used));
    if (next === undefined) {
        return formula;
    }
    const message = `Formula must not use its own result through ${next}.`;
    return { ...formula, content: { kind: "mistake", message, span: usedKeys.get(next) } };
}

function addUsedKeys(node: FormulaNode, usedKeys: Map<string, TokenSpan>): void {
    switch (node.kind) {
        case "number":
            break;
        case "field":
            usedKeys.set(node.key, usedKeys.get(node.key) ?? node.span);
            break;
        case "negation":
        case "squareRoot":
            addUsedKeys(node.part, usedKeys);
            break;
        case "arithmetic":
            addUsedKeys(node.left, usedKeys);
            addUsedKeys(node.right, usedKeys);
            break;
        case "round":
            addUsedKeys(node.part, usedKeys);
            if (node.decimals !== undefined) {
                addUsedKeys(node.decimals, usedKeys);
            }
            break;
        default:
            node satisfies never;
    }
}

function buildMistake(error: unknown): FormulaMistake {
    if (error instanceof FormulaError) {
        return { kind: "mistake", message: error.message, span: error.span };
    }
    throw error;
}
