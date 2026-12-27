import { readIndentation } from "./indentation";
import { buildId } from "./value";
import type { BracketSpacing, EntrySpacing, Field, JsonValue } from "./value";

const DEPTH_MAX = 500;
const WHITESPACE = /[ \t\r\n]*/y;
const LINE_COMMENT = /\/\/[^\r\n]*/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

// spaces and comments up to a line break
const REST_OF_LINE = /^(?:[ \t]|\/\*(?:[^*\r\n]|\*(?!\/))*\*\/)*(?:\/\/[^\r\n]*)?(?=[\r\n])/;

/** Text that is not JSON, with the line to fix in the message. */
export class JsonError extends Error {}

/** The content of one JSON file. */
export interface JsonFile {
    readonly before: string; // text above the root
    readonly root: JsonValue;
    readonly after: string; // text below the root
    readonly indentation: string;
    readonly lineEnding: string;
}

/** Reads JSON text and keeps everything needed to write the same text again. */
export function readJson(text: string): JsonFile {
    return new JsonReader(text).readJsonFile();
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
                return { kind: "group", id, fields: entries, spacing };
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
            throw this.buildError("must have a value: text in double quotes, a number, true, false, null, { or [");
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
        this.takeGap();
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
        return new JsonError(`Line ${line} ${rule}.`);
    }
}

// "" when more data follows on the same line
function findRestOfLine(gap: string): string {
    return REST_OF_LINE.exec(gap)?.[0] ?? "";
}
