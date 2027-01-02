import type { Completion } from "./completion";
import { findFieldReferences } from "./field-path";
import type { FieldPath, LookupCondition } from "./field-path";
import { readTokens } from "./tokens";
import type { Token } from "./tokens";

/** Part to complete between the brackets of an item, as in `lines[name: "Coffee"]`. */
export interface ItemCompletion extends Completion {
    readonly listPath: FieldPath;
    /** Offset after the opening bracket. */
    readonly itemStart: number;
    /** Offset of the closing bracket. That of the caret when it is missing. */
    readonly itemEnd: number;
    /** Fields and values before the last comma. Empty when one of them has a mistake. */
    readonly conditions: readonly LookupCondition[];
    /** Whether no comma is before the caret, so that an index can come. */
    readonly isFirst: boolean;
    /** Whether the typed part starts with a quote. */
    readonly isText: boolean;
    /** Key of the field whose value comes at the caret. Undefined where an index or a key comes. */
    readonly key?: string;
}

/**
 * Part to complete between brackets.
 *
 * @param text - Formula as typed.
 * @param caret - Offset of the caret.
 * @returns Index, key, or value at the caret. Null outside brackets, and where no list is before them.
 */
export function findItemCompletion(text: string, caret: number): ItemCompletion | null {
    const before = readTokens(text.slice(0, caret));
    const openIndex = findOpenBracket(before);
    const open = before.at(openIndex);
    const references = findFieldReferences(before.slice(0, Math.max(openIndex, 0)), "");
    const list = references.find(({ end }) => end === before.at(openIndex - 1)?.end);
    if (openIndex < 1 || open === undefined || list === undefined) {
        return null;
    }
    const commaIndex = findLastComma(before, openIndex);
    const [name, sign, ...value] = before.slice((commaIndex ?? openIndex) + 1);
    const key = name?.kind === "key" && sign?.kind === "colon" ? name.key : undefined;
    const typed = key === undefined ? name : value.at(0);
    const start = typed?.start ?? caret;
    const isText = typed?.kind === "text" || typed?.kind === "unclosed";
    const closeEnd = findPartEnd(text, caret, [",", "]"]);
    return {
        listPath: list.path,
        itemStart: open.end,
        itemEnd: findPartEnd(text, caret, ["]"]) ?? caret,
        isFirst: commaIndex === undefined,
        isText,
        conditions: commaIndex === undefined ? [] : readConditions(text, open.start, before[commaIndex].start),
        key,
        start,
        end: closeEnd === undefined ? caret : Math.max(caret, closeEnd - countSpaces(text.slice(caret, closeEnd))),
        query: text.slice(isText ? start + 1 : start, caret).replace(/["'\s]+$/, ""),
    };
}

// index of the innermost one around the caret, -1 inside parentheses and outside
function findOpenBracket(before: readonly Token[]): number {
    const openIndexes: number[] = [];
    for (const [index, { text }] of before.entries()) {
        if (text === "(" || text === "[") {
            openIndexes.push(index);
        }
        if (text === ")" || text === "]") {
            openIndexes.pop();
        }
    }
    const openIndex = openIndexes.at(-1) ?? -1;
    return before.at(openIndex)?.text === "[" ? openIndex : -1;
}

// the one before the part at the caret
function findLastComma(before: readonly Token[], openIndex: number): number | undefined {
    let level = 0;
    let commaIndex: number | undefined;
    for (const [index, { text }] of before.entries()) {
        if (index > openIndex && text === "[") {
            level += 1;
        }
        if (index > openIndex && text === "]") {
            level -= 1;
        }
        if (index > openIndex && text === "," && level === 0) {
            commaIndex = index;
        }
    }
    return commaIndex;
}

// offset of the first of the signs after the caret, not of one in brackets of its own. Undefined when it is missing
function findPartEnd(text: string, caret: number, signs: readonly string[]): number | undefined {
    let level = 0;
    for (const token of readTokens(text)) {
        if (token.start < caret) {
            continue;
        }
        if (level === 0 && signs.includes(token.text)) {
            return token.start;
        }
        if (token.text === "[") {
            level += 1;
        }
        if (token.text === "]") {
            level -= 1;
        }
    }
    return undefined;
}

function countSpaces(text: string): number {
    return text.length - text.trimEnd().length;
}

// empty when one of them has a mistake
function readConditions(text: string, openStart: number, commaStart: number): readonly LookupCondition[] {
    const references = findFieldReferences(readTokens(`${text.slice(0, commaStart)}]`), "");
    const places = references.flatMap((reference) => reference.places);
    const step = places.find(({ kind, start }) => kind === "item" && start === openStart)?.path.at(-1);
    return typeof step === "object" && step.kind === "lookup" ? step.conditions : [];
}
