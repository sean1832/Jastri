import { findIndentation } from "./indentation";
import { hasLineBreak } from "./json";
import type { JsonFile } from "./json";
import type { BracketSpacing, Entry, EntrySpacing, JsonValue } from "./value";

const LINE_BREAK = /[\r\n]/;
const COLON_AND_SPACES = /^\s*:\s*$/;
// a block comment, a line comment, or a line break with the indentation after it
const GAP_PART = /\/\*[^]*?\*\/|\/\/[^\r\n]*|(\r\n|\r|\n)([ \t]*)/g;
// a line of a block comment that is not empty
const COMMENT_LINE = /(\r\n|\r|\n)([ \t]*)(?![ \t\r\n])/g;

/** Text around the entries of one object or list. */
interface Lines {
    /** Spaces of one level. */
    readonly unit: string;
    readonly lineEnding: string;
    /** Whether every entry gets a line of its own. Else the lines stay as they are. */
    readonly isSplitting: boolean;
}

/**
 * File with another indentation. Comments and line breaks stay. A file on one line has none to follow, so each of its
 * fields and items gets a line of its own.
 *
 * @param file - File to change.
 * @param indentation - Spaces of one level.
 * @returns New file with the same ids. The same file when nothing changes.
 */
export function applyIndentation<File extends JsonFile>(file: File, indentation: string): File {
    const lines: Lines = { unit: indentation, lineEnding: file.lineEnding, isSplitting: isOnOneLine(file) };
    const root = indentValue(file.root, "", lines);
    if (root === file.root && indentation === file.indentation) {
        return file;
    }
    return { ...file, root, indentation };
}

/**
 * File on one line, without comments, trailing commas, or any space around the values. A line break at the end stays.
 *
 * @param file - File to change.
 * @returns New file with the same ids. The same file when nothing changes.
 */
export function minify<File extends JsonFile>(file: File): File {
    const root = minifyValue(file.root);
    const after = LINE_BREAK.test(file.after) ? file.lineEnding : "";
    if (root === file.root && file.before === "" && after === file.after) {
        return file;
    }
    return { ...file, before: "", root, after };
}

/**
 * Whether a file has a comment anywhere.
 *
 * @param file - File to look through.
 * @returns True for a line comment or a block comment.
 */
export function hasComments(file: JsonFile): boolean {
    return isComment(file.before) || isComment(file.after) || hasInnerComments(file.root);
}

/**
 * Whether the fields or items of a file share one line, as in a minified file.
 *
 * @param file - File to look at.
 * @returns False for a root with nothing inside.
 */
export function isOnOneLine({ root }: JsonFile): boolean {
    return findEntries(root).length > 0 && !hasLineBreak(root);
}

// ============ indentation ============

// line is the indentation of the line that the value starts on
function indentValue(value: JsonValue, line: string, lines: Lines): JsonValue {
    switch (value.kind) {
        case "text":
        case "number":
        case "boolean":
        case "null":
            return value;
        case "object": {
            const fields = indentEntries(value.fields, line, lines);
            const spacing = indentBrackets(value.spacing, value.fields.length, line, lines);
            return fields === value.fields && spacing === value.spacing ? value : { ...value, fields, spacing };
        }
        case "list": {
            const items = indentEntries(value.items, line, lines);
            const spacing = indentBrackets(value.spacing, value.items.length, line, lines);
            return items === value.items && spacing === value.spacing ? value : { ...value, items, spacing };
        }
        default:
            return value satisfies never;
    }
}

function indentEntries<Part extends Entry>(entries: readonly Part[], outerLine: string, lines: Lines): readonly Part[] {
    const innerLine = outerLine + lines.unit;
    const hasOwnLines = entries.some(({ spacing }) => findIndentation(spacing?.before ?? "") !== undefined);
    let line = outerLine; // [{ may open on one line, and then counts as one level
    const newEntries = entries.map((entry) => {
        const { spacing } = entry;
        if (lines.isSplitting) {
            line = innerLine;
            const value = indentValue(entry.value, line, lines);
            return changeEntry(entry, value, splitColon(entry), splitSpacing(spacing, line, lines));
        }
        const isOnNewLine = spacing === undefined ? hasOwnLines : findIndentation(spacing.before) !== undefined;
        if (isOnNewLine) {
            line = innerLine;
        }
        const value = indentValue(entry.value, line, lines);
        const colon = "colon" in entry && entry.colon !== undefined ? indentGap(entry.colon, innerLine) : undefined;
        if (spacing === undefined) {
            return changeEntry(entry, value, colon, undefined); // laid out like the entries beside it
        }
        const newSpacing: EntrySpacing = {
            before: indentGap(spacing.before, innerLine),
            beforeComma: indentGap(spacing.beforeComma, innerLine),
            afterComma: spacing.afterComma,
        };
        return changeEntry(entry, value, colon, newSpacing);
    });
    return keepSame(entries, newEntries);
}

function indentBrackets(
    spacing: BracketSpacing | undefined,
    entryCount: number,
    line: string,
    lines: Lines,
): BracketSpacing | undefined {
    if (spacing === undefined) {
        return undefined;
    }
    let beforeClosing = indentGap(spacing.beforeClosing, line + lines.unit, line);
    if (lines.isSplitting) {
        beforeClosing = isComment(beforeClosing) ? ` ${beforeClosing.trim()}` : "";
        if (entryCount > 0) {
            beforeClosing += lines.lineEnding + line;
        }
    }
    return beforeClosing === spacing.beforeClosing ? spacing : { ...spacing, beforeClosing };
}

function splitSpacing(spacing: EntrySpacing | undefined, line: string, { lineEnding }: Lines): EntrySpacing {
    const comment = spacing?.before.trim() ?? "";
    return {
        before: lineEnding + line + (comment === "" ? "" : `${comment} `),
        beforeComma: isComment(spacing?.beforeComma ?? "") ? (spacing?.beforeComma ?? "") : "",
        afterComma: spacing?.afterComma ?? "",
    };
}

function splitColon(entry: Entry): string | undefined {
    if (!("key" in entry)) {
        return undefined;
    }
    return COLON_AND_SPACES.test(entry.colon ?? ":") ? ": " : entry.colon;
}

// every line of the gap gets the indentation, and the last one may get another
function indentGap(gap: string, indentation: string, lastIndentation = indentation): string {
    if (!LINE_BREAK.test(gap)) {
        return gap;
    }
    let oldIndentation: string | undefined; // of the current line, unknown before the first line break
    return gap.replace(GAP_PART, (part: string, lineBreak: string | undefined, spaces: string, offset: number) => {
        if (lineBreak !== undefined) {
            oldIndentation = spaces;
            const end = offset + part.length;
            if (end === gap.length) {
                return lineBreak + lastIndentation;
            }
            return LINE_BREAK.test(gap[end]) ? lineBreak : lineBreak + indentation; // an empty line has none
        }
        return oldIndentation === undefined ? part : moveComment(part, oldIndentation, indentation);
    });
}

// the lines of a block comment keep their places below its first line
function moveComment(comment: string, oldIndentation: string, indentation: string): string {
    return comment.replace(COMMENT_LINE, (line: string, lineBreak: string, spaces: string) => {
        if (!spaces.startsWith(oldIndentation)) {
            return line;
        }
        return lineBreak + indentation + spaces.slice(oldIndentation.length);
    });
}

// ============ moved entries ============

/** Lines that the entries of one object or list are on. */
export interface EntryLayout {
    /** Indentation of the line that the object or list starts on. */
    readonly outerLine: string;
    /** Indentation of the line that an entry starts on. */
    readonly line: string;
    /** Whether the entries share one line. */
    readonly isOneLine: boolean;
}

/**
 * Lines that a new entry of an object or list gets.
 *
 * @param file - File to look in.
 * @param containerId - Id of the object or list. It may be empty.
 * @returns Layout, undefined when no object or list has the id.
 */
export function findEntryLayout(file: JsonFile, containerId: number): EntryLayout | undefined {
    return findLayoutIn(file.root, containerId, "", false, file.indentation);
}

// the same rules as for writing entries without spacing
function findLayoutIn(
    value: JsonValue,
    containerId: number,
    outerLine: string,
    isOuterOneLine: boolean,
    unit: string,
): EntryLayout | undefined {
    if (value.kind !== "object" && value.kind !== "list") {
        return undefined;
    }
    const entries = findEntries(value);
    const ownLines = entries.map(({ spacing }) => findIndentation(spacing?.before ?? ""));
    const ownLine = ownLines.find((line) => line !== undefined);
    const isOneLine = ownLine === undefined && (isOuterOneLine || entries.some(({ spacing }) => spacing !== undefined));
    const line = ownLine ?? (isOneLine ? outerLine : outerLine + unit);
    if (value.id === containerId) {
        return { outerLine, line, isOneLine };
    }
    const isInnerOneLine = isOneLine && !hasLineBreak(value);
    for (const [index, entry] of entries.entries()) {
        const layout = findLayoutIn(entry.value, containerId, ownLines[index] ?? line, isInnerOneLine, unit);
        if (layout !== undefined) {
            return layout;
        }
    }
    return undefined;
}

/**
 * Entry laid out for another object or list. Its comments stay, and so do the line breaks inside its value.
 *
 * @param entry - Entry to move.
 * @param layout - Lines of its new place.
 * @param file - File that holds the new place.
 * @returns New entry with the same ids. Without comments around it, it has no spacing and follows the entries beside it.
 */
export function fitEntry<Part extends Entry>(entry: Part, layout: EntryLayout, file: JsonFile): Part {
    const lines: Lines = { unit: file.indentation, lineEnding: file.lineEnding, isSplitting: false };
    const value = indentValue(entry.value, layout.line, lines);
    const oldColon = "colon" in entry ? (entry.colon ?? ":") : ":";
    const colon = COLON_AND_SPACES.test(oldColon) ? undefined : indentGap(oldColon, layout.line);
    return changeEntry(entry, value, colon, fitSpacing(entry.spacing, layout, lines));
}

function fitSpacing(
    spacing: EntrySpacing | undefined,
    { line, isOneLine }: EntryLayout,
    { lineEnding }: Lines,
): EntrySpacing | undefined {
    if (spacing === undefined) {
        return undefined;
    }
    const { beforeComma, afterComma } = spacing;
    if (![spacing.before, beforeComma, afterComma].some(isComment)) {
        return undefined;
    }
    let before = indentGap(spacing.before, line);
    if (!isOneLine && findIndentation(before) === undefined) {
        before = lineEnding + line + before.trimStart();
    }
    if (isOneLine && !isComment(before)) {
        before = " ";
    }
    return { before, beforeComma: indentGap(beforeComma, line), afterComma };
}

// ============ minify ============

function minifyValue(value: JsonValue): JsonValue {
    switch (value.kind) {
        case "text":
        case "number":
        case "boolean":
        case "null":
            return value;
        case "object": {
            const fields = minifyEntries(value.fields);
            const spacing = minifyBrackets(value.spacing);
            return fields === value.fields && spacing === value.spacing ? value : { ...value, fields, spacing };
        }
        case "list": {
            const items = minifyEntries(value.items);
            const spacing = minifyBrackets(value.spacing);
            return items === value.items && spacing === value.spacing ? value : { ...value, items, spacing };
        }
        default:
            return value satisfies never;
    }
}

function minifyEntries<Part extends Entry>(entries: readonly Part[]): readonly Part[] {
    const newEntries = entries.map((entry) => {
        const colon = "key" in entry ? ":" : undefined;
        return changeEntry(entry, minifyValue(entry.value), colon, { before: "", beforeComma: "", afterComma: "" });
    });
    return keepSame(entries, newEntries);
}

function minifyBrackets(spacing: BracketSpacing | undefined): BracketSpacing {
    if (spacing?.afterOpening === "" && spacing.beforeClosing === "" && !spacing.hasTrailingComma) {
        return spacing;
    }
    return { afterOpening: "", beforeClosing: "", hasTrailingComma: false };
}

// ============ entries ============

// the same entry when nothing changes, so that an edit without effect is no undo step
function changeEntry<Part extends Entry>(
    entry: Part,
    value: JsonValue,
    colon: string | undefined,
    spacing: EntrySpacing | undefined,
): Part {
    const oldColon = "colon" in entry ? entry.colon : undefined;
    const isSameSpacing =
        spacing?.before === entry.spacing?.before &&
        spacing?.beforeComma === entry.spacing?.beforeComma &&
        spacing?.afterComma === entry.spacing?.afterComma;
    if (value === entry.value && colon === oldColon && isSameSpacing) {
        return entry;
    }
    return "key" in entry ? { ...entry, value, colon, spacing } : { ...entry, value, spacing };
}

function keepSame<Part extends Entry>(entries: readonly Part[], newEntries: readonly Part[]): readonly Part[] {
    return newEntries.every((entry, index) => entry === entries[index]) ? entries : newEntries;
}

function findEntries(value: JsonValue): readonly Entry[] {
    switch (value.kind) {
        case "object":
            return value.fields;
        case "list":
            return value.items;
        case "text":
        case "number":
        case "boolean":
        case "null":
            return [];
        default:
            return value satisfies never;
    }
}

function hasInnerComments(value: JsonValue): boolean {
    if (value.kind !== "object" && value.kind !== "list") {
        return false;
    }
    if (isComment(value.spacing?.afterOpening ?? "") || isComment(value.spacing?.beforeClosing ?? "")) {
        return true;
    }
    return findEntries(value).some((entry) => {
        const { before = "", beforeComma = "", afterComma = "" } = entry.spacing ?? {};
        const colon = "colon" in entry ? (entry.colon ?? "") : "";
        return [before, beforeComma, afterComma, colon].some(isComment) || hasInnerComments(entry.value);
    });
}

// a gap holds nothing but spaces, line breaks, a colon, and comments
function isComment(gap: string): boolean {
    return gap.includes("/");
}
