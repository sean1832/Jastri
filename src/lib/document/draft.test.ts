import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { isDraft, readTextEdit, writeText } from "./draft";
import type { Draft } from "./draft";
import { readJson } from "./json";

const TEXT = '// shop\r\n{\r\n    "port": 80\r\n}\r\n';

/** Draft of a text that must not be JSON. */
function buildDraft(state: JastriDocument | Draft, text: string): Draft {
    const draft = readTextEdit(state, text);
    if (!isDraft(draft)) {
        throw new Error("Text must not be JSON.");
    }
    return draft;
}

test("keeps text that is not JSON, beside the last document", () => {
    const document = buildDocument(readJson(TEXT));
    const text = TEXT.replace("80", "");

    const draft = buildDraft(document, text);

    expect(draft.document).toBe(document);
    expect(writeText(draft)).toBe(text);
    expect(draft.change.insert.length).toBeLessThan(5);
    expect(draft.error.message).toMatch(/^Line 3 must have a value/);
    expect(text.slice(0, draft.error.position)).toMatch(/"port": $/);
});

test("goes on from the last document, however many drafts come between", () => {
    const document = buildDocument(readJson(TEXT));
    const first = buildDraft(document, TEXT.replace("80", ""));
    const second = buildDraft(first, "");

    expect(second.document).toBe(document);
    expect(writeText(second)).toBe("");

    const fixed = readTextEdit(second, TEXT.replace("80", "8080"));
    expect(isDraft(fixed)).toBe(false);
    expect(writeText(fixed)).toBe(TEXT.replace("80", "8080"));
    expect(readTextEdit(second, TEXT)).toBe(document);
});
