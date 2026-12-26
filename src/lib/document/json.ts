import { buildId } from "./value";
import type { Field, GroupValue, JsonValue, ListValue } from "./value";

const DEPTH_MAX = 500;
const SPACE = /[ \t\r\n]*/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/** Text that is not JSON, with the line to fix in the message */
export class JsonError extends Error {}

/** Read JSON text and keeps number text, key order, and repeated keys. */
export function readJson(text: string): JsonValue {
    return new JsonReader(text).readJsonFile();
}

class JsonReader {
    private readonly text: string;
    private position = 0;
    private depth = 0;

    constructor(text: string) {
        this.text = text;
    }

    readJsonFile(): JsonValue {
        this.skipSpace();
        const root = this.readValue();
        this.skipSpace();
        if (this.position < this.text.length) {
            throw this.buildError("must not have anything after the end of the data");
        }
        return root;
    }

    // ==========================
    // read value types
    // ==========================

    private readValue(): JsonValue {
        switch (this.text[this.position]) {
            case "{":
                return this.readGroup();
            case "[":
                return this.readList();
            case '"':
                return { kind: "text", id: buildId(), text: this.readText() };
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

    private readGroup(): GroupValue {
        const id = buildId();
        const fields: Field[] = [];
        let hasNext = this.open("{", "}");
        while (hasNext) {
            fields.push(this.readField());
            hasNext = this.takeSeparator("}");
        }
        return { kind: "group", id, fields };
    }

    private readList(): ListValue {
        const id = buildId();
        const items: JsonValue[] = [];
        let hasNext = this.open("[", "]");
        while (hasNext) {
            items.push(this.readValue());
            hasNext = this.takeSeparator("]");
        }
        return { kind: "list", id, items };
    }

    private readField(): Field {
        if (this.text[this.position] !== '"') {
            throw this.buildError("must have a key in double quotes");
        }
        const key = this.readText();
        this.skipSpace();
        if (!this.take(":")) {
            throw this.buildError("must have a colon after the key");
        }
        this.skipSpace();
        return { key, value: this.readValue() };
    }

    private readText(): string {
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
        try {
            return JSON.parse(this.text.slice(start, this.position)); // decodes escapes
        } catch {
            throw this.buildError("escape every tab and backslash inside text", start);
        }
    }

    // ==========================
    // semantics
    // ==========================

    // false when the group or list is empty
    private open(opening: "{" | "[", closing: "}" | "]"): boolean {
        this.depth += 1;
        if (this.depth > DEPTH_MAX) {
            throw this.buildError(`must be nested at most ${DEPTH_MAX} levels deep`);
        }
        this.take(opening);
        this.skipSpace();
        return !this.close(closing);
    }

    private close(closing: "}" | "]"): boolean {
        if (!this.take(closing)) {
            return false;
        }
        this.depth -= 1;
        return true;
    }

    // false when the group or list ends
    private takeSeparator(closing: "}" | "]"): boolean {
        const valueEnd = this.position;
        this.skipSpace();
        if (this.close(closing)) {
            return false;
        }
        if (!this.take(",")) {
            throw this.buildError(`have a comma or ${closing} after the value`, valueEnd);
        }
        const commaEnd = this.position;
        this.skipSpace();
        if (this.text[this.position] === closing) {
            throw this.buildError(`not have a comma before ${closing}`, commaEnd);
        }
        return true;
    }

    // ==========================
    // helpers
    // ==========================

    // {    "title": "Menu" }
    // ^   ^
    // |   after skipSpace
    // before skipSpace
    private skipSpace(): void {
        this.takePattern(SPACE);
        if (this.text.startsWith("//", this.position) || this.text.startsWith("/*", this.position)) {
            throw this.buildError("must not have a comment, because saving would remove it");
        }
    }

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

    private buildError(constraint: string, position = this.position): JsonError {
        const line = this.text.slice(0, position).split("\n").length;
        return new JsonError(`Line ${line} ${constraint}.`);
    }
}
