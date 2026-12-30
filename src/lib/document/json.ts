import { findIndentation, readIndentation } from "./indentation";
import { buildId } from "./value";
import type { BracketSpacing, Entry, EntrySpacing, Field, JsonValue } from "./value";
import type { ValueRange } from "./value-range";

const DEPTH_MAX = 500;
const VALUE_RULE = "must have a value: text in double quotes, a number, true, false, null, { or [";
const WHITESPACE = /[ \t\r\n]*/y;
const LINE_SPACE = /[ \t]*/y;
const LINE_COMMENT = /\/\/[^\r\n]*/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const ONLY_A_NUMBER = new RegExp(`^(?:${NUMBER.source})$`);

// spaces and comments up to a line break
const REST_OF_LINE = /^(?:[ \t]|\/\*(?:[^*\r\n]|\*(?!\/))*\*\/)*(?:\/\/[^\r\n]*)?(?=[\r\n])/;
// ending in a // comment
const ENDS_IN_LINE_COMMENT = /^(?:[ \t]|\/\*(?:[^*\r\n]|\*(?!\/))*\*\/)*\/\//;

/** Text that is not JSON, with the line to fix in the message. */
export class JsonError extends Error {
    /**
     * @param message - Line to fix, and the rule for it.
     * @param position - Offset of the place to fix, in the text that was read.
     */
    constructor(
        message: string,
        readonly position: number,
    ) {
        super(message);
    }
}

/** The content of one JSON file. */
export interface JsonFile {
    readonly before: string; // text above the root
    readonly root: JsonValue;
    readonly after: string; // text below the root
    readonly indentation: string;
    readonly lineEnding: string;
}

/**
 * Content of a JSON file, with everything needed to write the same text again.
 *
 * @param text - Whole text of the file, without a byte order mark.
 * @returns Root value, with the text around it.
 * @throws JsonError for text that is not JSON. Comments and trailing commas are allowed.
 */
export function readJson(text: string): JsonFile {
    return new JsonReader(text).readJsonFile();
}

/**
 * Text of a JSON file, with the original text for every part that did not change.
 *
 * @param file - File to write.
 * @returns Whole text of the file, without a byte order mark.
 */
export function writeJson(file: JsonFile): string {
    return file.before + writeValue(file.root, buildRootPlace(file)) + file.after;
}

/**
 * Where every value is in the text that `writeJson` gives. Takes about as long.
 *
 * @param file - File to look through.
 * @returns Ranges in file order, that of the root first.
 */
export function findValueRanges(file: JsonFile): ValueRange[] {
    const start = file.before.length;
    const root: WrittenRange = { valueId: file.root.id, parentIndex: -1, from: start, valueFrom: start, to: start };
    const ranges = [root];
    root.to = start + writeValue(file.root, buildRootPlace(file, ranges)).length;
    return ranges;
}

/**
 * Whether two versions of a file have the same text.
 *
 * @param file - One version.
 * @param other - Other version, made from the first one or the other way round.
 * @returns True when nothing was edited in between.
 */
export function isSameJson(file: JsonFile, other: JsonFile): boolean {
    return file.root === other.root && file.before === other.before && file.after === other.after;
}

/**
 * Whether a text is a number that JSON allows. `007`, `.5`, and `1,000` are not.
 *
 * @param text - Text without spaces around it.
 * @returns True for a JSON number.
 */
export function isNumberText(text: string): boolean {
    return ONLY_A_NUMBER.test(text);
}

// ==========================
// reader
// ==========================

class JsonReader {
    private readonly text: string;
    private position = 0;
    private depth = 0;

    constructor(text: string) {
        this.text = text;
    }

    readJsonFile(): JsonFile {
        const before = this.takeGap();
        const root = this.readValue();
        const after = this.takeGap();
        if (this.position < this.text.length) {
            throw this.buildError("must not have anything after the end of the data");
        }
        let lineEnding = "\n";
        if (/^[^\n]*\r\n/.test(this.text)) {
            lineEnding = "\r\n";
        }
        return { before, root, after, indentation: readIndentation(this.text), lineEnding };
    }

    private readValue(): JsonValue {
        switch (this.text[this.position]) {
            case "{": {
                const id = buildId();
                const { entries, spacing } = this.readEntries("}", () => this.readField());
                return { kind: "object", id, fields: entries, spacing };
            }
            case "[": {
                const id = buildId();
                const { entries, spacing } = this.readEntries("]", () => ({ value: this.readValue() }));
                return { kind: "list", id, items: entries, spacing };
            }
            case '"':
                return { kind: "text", id: buildId(), ...this.readText() };
            default:
                return this.readWord();
        }
    }

    // true, false, null, or a number
    private readWord(): JsonValue {
        if (this.take("true")) {
            return { kind: "boolean", id: buildId(), isTrue: true };
        }
        if (this.take("false")) {
            return { kind: "boolean", id: buildId(), isTrue: false };
        }
        if (this.take("null")) {
            return { kind: "null", id: buildId() };
        }
        const numberText = this.takePattern(NUMBER);
        if (numberText === "") {
            throw this.buildError(VALUE_RULE);
        }
        return { kind: "number", id: buildId(), text: numberText };
    }

    private readField(): Field {
        if (this.text[this.position] !== '"') {
            throw this.buildError("must have a key in double quotes");
        }
        const { text: key, source: keySource } = this.readText();
        const colonStart = this.position;
        this.takeGap();
        if (!this.take(":")) {
            throw this.buildError("must have a colon after the key");
        }
        this.takePattern(LINE_SPACE);
        const valueStart = this.position;
        this.takeGap();
        if (/^[,\]}]?$/.test(this.text.charAt(this.position))) {
            throw this.buildError(VALUE_RULE, valueStart); // the next token may be lines below
        }
        const colon = this.text.slice(colonStart, this.position);
        return { key, keySource, colon, value: this.readValue() };
    }

    // all fields or items, and the text around each
    private readEntries<Entry>(closing: "}" | "]", readEntry: () => Entry) {
        this.depth += 1;
        if (this.depth > DEPTH_MAX) {
            throw this.buildError(`must be nested at most ${DEPTH_MAX} levels deep`);
        }
        this.position += 1; // opening bracket
        let gap = this.takeGap();
        const afterOpening = findRestOfLine(gap);
        let before = gap.slice(afterOpening.length);
        let hasTrailingComma = false;
        const entries: (Entry & { readonly spacing: EntrySpacing })[] = [];

        while (!this.take(closing)) {
            const entry = readEntry();
            const entryEnd = this.position;
            let beforeComma = "";
            gap = this.takeGap();
            hasTrailingComma = this.take(",");
            if (hasTrailingComma) {
                beforeComma = gap;
                gap = this.takeGap();
            } else if (this.text[this.position] !== closing) {
                throw this.buildError(`must have a comma or ${closing} after the value`, entryEnd);
            }
            const afterComma = findRestOfLine(gap);
            entries.push({ ...entry, spacing: { before, beforeComma, afterComma } });
            before = gap.slice(afterComma.length);
        }

        this.depth -= 1;
        const spacing: BracketSpacing = { afterOpening, beforeClosing: before, hasTrailingComma };
        return { entries, spacing };
    }

    // source only when writing the text again would differ
    private readText(): { text: string; source?: string } {
        const start = this.position;
        this.position += 1;
        while (this.text[this.position] !== '"') {
            if (this.position >= this.text.length || this.text[this.position] === "\n") {
                throw this.buildError("must close its text with a double quote", start);
            }
            if (this.text[this.position] === "\\") {
                this.position += 1; // escaped character
            }
            this.position += 1;
        }
        this.position += 1;
        const source = this.text.slice(start, this.position);
        let text: string;
        try {
            text = JSON.parse(source); // decodes escapes
        } catch {
            throw this.buildError("must escape every tab and backslash inside text", start);
        }
        if (JSON.stringify(text) === source) {
            return { text };
        }
        return { text, source };
    }

    // moves past spaces, line breaks, and comments
    private takeGap(): string {
        const start = this.position;
        this.takePattern(WHITESPACE);
        while (this.takeComment()) {
            this.takePattern(WHITESPACE);
        }
        return this.text.slice(start, this.position);
    }

    private takeComment(): boolean {
        if (this.takePattern(LINE_COMMENT) !== "") {
            return true;
        }
        if (!this.text.startsWith("/*", this.position)) {
            return false;
        }
        const end = this.text.indexOf("*/", this.position + 2);
        if (end === -1) {
            throw this.buildError("must close its comment with */");
        }
        this.position = end + 2;
        return true;
    }

    // moves past the word when it is next
    private take(word: string): boolean {
        if (!this.text.startsWith(word, this.position)) {
            return false;
        }
        this.position += word.length;
        return true;
    }

    // moves past the match, "" when nothing matches
    private takePattern(pattern: RegExp): string {
        pattern.lastIndex = this.position;
        const match = pattern.exec(this.text);
        if (match === null) {
            return "";
        }
        this.position += match[0].length;
        return match[0];
    }

    private buildError(rule: string, position = this.position): JsonError {
        const line = this.text.slice(0, position).split("\n").length;
        return new JsonError(`Line ${line} ${rule}.`, position);
    }
}

// "" when more data follows on the same line
function findRestOfLine(gap: string): string {
    return REST_OF_LINE.exec(gap)?.[0] ?? "";
}

// ==========================
// writer
// ==========================


// where a value is written
interface Place {
    readonly start: number; // offset in the file
    readonly rangeIndex: number; // index of its own range
    readonly ranges: WrittenRange[] | null; // null when nobody needs them
    readonly lineEnding: string;
    readonly indentationUnit: string; // one level
    readonly indentation: string; // of the current line
    readonly isOneLine: boolean;
}

// the end is known only after the values inside
type WrittenRange = Omit<ValueRange, "to"> & { to: number };

function buildRootPlace(file: JsonFile, ranges: WrittenRange[] | null = null): Place {
    return {
        start: file.before.length,
        rangeIndex: 0,
        ranges,
        lineEnding: file.lineEnding,
        indentationUnit: file.indentation,
        indentation: "",
        isOneLine: false,
    };
}

function writeValue(value: JsonValue, place: Place): string {
    switch (value.kind) {
        case "text":
            return value.source ?? JSON.stringify(value.text);
        case "number":
            return value.text;
        case "boolean":
            return String(value.isTrue);
        case "null":
            return "null";
        case "object":
            return `{${writeEntries(value.fields, value.spacing, place)}}`;
        case "list":
            return `[${writeEntries(value.items, value.spacing, place)}]`;
        default:
            return value satisfies never;
    }
}

// everything between the brackets
function writeEntries(entries: readonly Entry[], spacing: BracketSpacing | undefined, outer: Place): string {
    const inner = resolveInnerPlace(entries, outer);
    // [{ may open on one line while the object itself spans several
    const isValueOneLine = inner.isOneLine && !entries.some((entry) => hasLineBreak(entry.value));
    const { ranges } = outer;
    const textStart = outer.start + 1; // after the bracket
    let text = "";
    let restOfLine = spacing?.afterOpening ?? "";

    for (const [index, entry] of entries.entries()) {
        const before = entry.spacing?.before ?? buildBefore(entries, index, inner);
        text += endLine(restOfLine, before, outer.lineEnding) + before;
        const from = textStart + text.length;
        if ("key" in entry) {
            text += entry.keySource ?? JSON.stringify(entry.key);
            text += entry.colon ?? buildColon(entries);
        }
        const indentation = findIndentation(before) ?? inner.indentation;
        const start = textStart + text.length;
        const rangeIndex = ranges?.length ?? 0;
        ranges?.push({ valueId: entry.value.id, parentIndex: outer.rangeIndex, from, valueFrom: start, to: start });
        text += writeValue(entry.value, { ...inner, start, rangeIndex, indentation, isOneLine: isValueOneLine });
        if (ranges !== null) {
            ranges[rangeIndex].to = textStart + text.length;
        }
        text += entry.spacing?.beforeComma ?? "";
        if (index < entries.length - 1 || spacing?.hasTrailingComma) {
            text += ",";
        }
        restOfLine = entry.spacing?.afterComma ?? "";
    }

    const beforeClosing = resolveBeforeClosing(entries, spacing, inner, outer);
    return text + endLine(restOfLine, beforeClosing, outer.lineEnding) + beforeClosing;
}

// new entries are laid out like the original ones beside them
function resolveInnerPlace(entries: readonly Entry[], outer: Place): Place {
    for (const entry of entries) {
        const indentation = findIndentation(entry.spacing?.before ?? "");
        if (indentation !== undefined) {
            return { ...outer, indentation, isOneLine: false };
        }
    }
    if (outer.isOneLine || hasOriginalEntry(entries)) {
        return { ...outer, isOneLine: true };
    }
    return { ...outer, indentation: outer.indentation + outer.indentationUnit };
}

function buildBefore(entries: readonly Entry[], index: number, inner: Place): string {
    if (!inner.isOneLine) {
        return inner.lineEnding + inner.indentation;
    }
    if (index === 0) {
        return "";
    }
    const neighbor = entries.slice(1).find((entry) => entry.spacing?.before.trim() === "");
    return neighbor?.spacing?.before ?? " ";
}

function buildColon(entries: readonly Entry[]): string {
    for (const entry of entries) {
        if ("key" in entry && entry.colon?.trim() === ":") {
            return entry.colon;
        }
    }
    return ": ";
}

function resolveBeforeClosing(
    entries: readonly Entry[],
    spacing: BracketSpacing | undefined,
    inner: Place,
    outer: Place,
): string {
    const original = spacing?.beforeClosing ?? "";
    if (entries.length === 0 || inner.isOneLine || hasOriginalEntry(entries)) {
        return original;
    }
    if (original.trim() !== "" || findIndentation(original) !== undefined) {
        return original; // comment or line break
    }
    return outer.lineEnding + outer.indentation;
}

/**
 * Whether an object or list spans several lines.
 *
 * @param value - Value to look at.
 * @returns True when a field or item inside is on a line of its own. False for a primitive value.
 */
export function hasLineBreak(value: JsonValue): boolean {
    let entries: readonly Entry[] = [];
    if (value.kind === "object") {
        entries = value.fields;
    }
    if (value.kind === "list") {
        entries = value.items;
    }
    return entries.some((entry) => {
        return findIndentation(entry.spacing?.before ?? "") !== undefined || hasLineBreak(entry.value);
    });
}

function hasOriginalEntry(entries: readonly Entry[]): boolean {
    return entries.some((entry) => entry.spacing !== undefined);
}

// adds a line break when a // comment would hide what comes next
function endLine(restOfLine: string, next: string, lineEnding: string): string {
    if (ENDS_IN_LINE_COMMENT.test(restOfLine) && !/^[\r\n]/.test(next)) {
        return restOfLine + lineEnding;
    }
    return restOfLine;
}
