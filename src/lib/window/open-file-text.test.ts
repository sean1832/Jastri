import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { changeSettings, replaceValue } from "../document/edits";
import { JsonError, readJson, writeJson } from "../document/json";
import { toggleLock } from "../document/lock";
import { findShape } from "../document/shape";
import type { JsonValue } from "../document/value";
import { OpenFile, readOpenFile } from "./open-file.svelte";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const PATH = "D:\\cafe\\menu.json";
const TEXT = '{ "day": "2026-12-28", "star": "#fff" }';
const DRAFT_TEXT = TEXT.replace('"2026-12-28"', "");

/** File that shows its JSON beside the form. */
function buildFile(text = TEXT): OpenFile {
    const file = new OpenFile(readJson(text), null);
    file.view = "both";
    return file;
}

function findFieldValue({ document }: OpenFile, index: number): JsonValue {
    if (document.root.kind !== "object") {
        throw new Error("Root must be an object.");
    }
    return document.root.fields[index].value;
}

/** Pretend disk with one file and its sidecar. Gives every text that is written. */
function mockDisk(text: string, sidecarText: string): string[] {
    const writtenTexts: string[] = [];
    mockIPC((command, values) => {
        const { path, text: newText } = values as { path: string; text?: string };
        const stamp = { modifiedMicroseconds: 1, sizeBytes: 1 };
        if (command === "write_text_file") {
            writtenTexts.push(newText ?? "");
        }
        if (command === "read_text_file") {
            return { text: path === PATH ? text : sidecarText, encoding: "utf8", stamp };
        }
        return stamp;
    });
    return writtenTexts;
}

test("takes an edit of the text as an edit of the document", () => {
    const file = buildFile();
    const day = findFieldValue(file, 0);
    file.selectedId = day.id;

    file.editText(TEXT.replace("28", "29"));

    expect(writeJson(file.document)).toBe(TEXT.replace("28", "29"));
    expect(findFieldValue(file, 0).id).toBe(file.selectedId);
    expect([file.draft, file.isUnsaved, file.canUndo]).toEqual([null, true, true]);

    file.undo();
    expect([file.text, file.isUnsaved]).toEqual([TEXT, false]);
});

test("keeps a draft beside the last document, as unsaved work", () => {
    const file = buildFile();
    const { document } = file;

    file.editText(DRAFT_TEXT);

    expect(file.document).toBe(document);
    expect(file.text).toBe(DRAFT_TEXT);
    expect(file.draft?.error.message).toMatch(/^Line 1 must have a value/);
    expect([file.isUnsaved, file.canSave]).toEqual([true, true]);

    file.editText(TEXT);
    expect(file.document).toBe(document);
    expect([file.draft, file.isUnsaved]).toEqual([null, false]);
});

test("never writes a draft to the disk", async () => {
    const writtenTexts = mockDisk(TEXT, "{}");
    const file = await readOpenFile(PATH);
    file.editText(DRAFT_TEXT);

    await expect(file.save()).rejects.toThrow(JsonError);
    await expect(file.saveAs("D:\\cafe\\copy.json")).rejects.toThrow(JsonError);

    expect(writtenTexts).toEqual([]);
    expect([file.isSaving, file.isUnsaved, file.name]).toEqual([false, true, "menu.json"]);
});

test("does not let an edit of the form replace a draft", () => {
    const file = buildFile();
    file.editText(DRAFT_TEXT);
    file.edit(replaceValue(file.document, findFieldValue(file, 0).id, { kind: "null", id: 0 }));
    file.edit(toggleLock(file.document));
    expect([file.text, file.isLocked]).toEqual([DRAFT_TEXT, false]);
});

test("undoes and redoes the typing of a draft step by step while the text shows", () => {
    const file = buildFile("[1]");
    file.editText("[1,");
    file.editText("[1, 2");
    file.editText("[1, 2]");

    const undone = [1, 2, 3].map(() => {
        file.undo();
        return file.text;
    });
    expect(undone).toEqual(["[1, 2", "[1,", "[1]"]);
    file.redo();
    expect([file.text, file.draft !== null]).toEqual(["[1,", true]);
});

test("takes the edits of one visit back in one step", () => {
    const file = buildFile("[1]");
    file.editText("[1,", 7);
    file.editText("[1, 2]", 7);
    file.editText("[1, 23]", 8);
    file.undo();
    expect(file.text).toBe("[1, 2]");
    file.undo();
    expect([file.text, file.canUndo]).toEqual(["[1]", false]);
});

test("passes over drafts when only the form shows", () => {
    const file = buildFile("[1]");
    file.editText("[1,");
    file.editText("[1, 2]");
    file.view = "form";
    file.undo();
    expect([file.text, file.canUndo]).toEqual(["[1]", false]);
    file.redo();
    expect(file.text).toBe("[1, 2]");
});

test("still brings back a draft in the form when nothing else is left", () => {
    const file = buildFile("[1]");
    file.editText("[1,");
    file.view = "form";
    file.undo();
    expect(file.text).toBe("[1]");
    file.redo();
    expect(file.text).toBe("[1,");
});

test("lists a draft first among the problems, until the text is JSON again", () => {
    const file = buildFile('{ "a": 1, "a": 2 }');
    const [repeat] = file.problemList.problems;

    file.editText('{ "a": 1, "a": }');
    expect(file.isChecked).toBe(false);
    file.checkProblems();
    expect(file.isChecked).toBe(true);
    file.editText('{ "a": 1, "a": ');
    file.checkProblems();
    expect(file.problemList.problems).toEqual([
        { message: file.draft?.error.message, isTextProblem: true, containerIds: [] },
        repeat,
    ]);

    file.editText('{ "a": 1 }');
    file.checkProblems();
    expect(file.problemList.problems).toEqual([]);
});

test("moves settings with a key that is typed letter by letter past another key", () => {
    const file = buildFile();
    file.edit(changeSettings(file.document, findFieldValue(file, 0).id, { textType: "dateTime" }));
    file.edit(changeSettings(file.document, findFieldValue(file, 1).id, { textType: "color" }));

    for (const key of ['"', '"s', '"star"', '"start"']) {
        file.editText(TEXT.replace('"day"', key));
    }
    expect(file.document.schema.rootShape.fields).toEqual(
        new Map([
            ["star", { textType: "color" }],
            ["start", { textType: "dateTime" }],
        ]),
    );
});

test("starts anew when the typing goes on at another place", () => {
    const file = buildFile('{ "a": 1, "b": 2, "c": 3 }');
    file.edit(changeSettings(file.document, findFieldValue(file, 0).id, { minimum: "1" }));
    file.editText('{ "x": 1, "b": 2, "c": 3 }');
    file.editText('{ "x": 1, "b": 2, "z": 3 }');
    file.edit(changeSettings(file.document, findFieldValue(file, 2).id, { minimum: "3" }));
    file.editText('{ "x": 1, "b": 2, "zz": 3 }');
    expect(file.document.schema.rootShape.fields).toEqual(
        new Map([
            ["x", { minimum: "1" }],
            ["zz", { minimum: "3" }],
        ]),
    );
});

test("is unsaved after an edit of a comment above or below the data", async () => {
    mockDisk("// a\n[1]\n// b\n", "{}");
    const file = await readOpenFile(PATH);
    file.view = "both";
    file.editText("// aa\n[1]\n// b\n");
    expect(file.isUnsaved).toBe(true);
    file.undo();
    expect(file.isUnsaved).toBe(false);
    file.editText("// a\n[1]\n// bb\n");
    expect(file.isUnsaved).toBe(true);
    await file.save();
    expect(file.isUnsaved).toBe(false);
});

test("leaves the text alone while the structure is locked", () => {
    const file = buildFile();
    file.edit(toggleLock(file.document));
    file.editText(TEXT.replace("28", "29"));
    file.editText(DRAFT_TEXT);
    expect([file.text, file.draft]).toEqual([TEXT, null]);
});

test("keeps a draft when only the settings are read again", async () => {
    mockDisk(TEXT, '{ "properties": { "star": { "x-input": "color" } } }');
    const file = await readOpenFile(PATH);
    file.editText(DRAFT_TEXT);

    await file.reloadSidecar();

    expect(file.text).toBe(DRAFT_TEXT);
    expect(findShape(file.document.schema.rootShape, ["star"])?.textType).toBe("color");
});

// ============ typing ============

test("reads typed text after a pause, and is unsaved at once", () => {
    vi.useFakeTimers();
    const file = buildFile("[1]");
    const readText = vi.fn(() => "[12]");

    file.typeText(readText, 1);
    vi.advanceTimersByTime(100);
    file.typeText(readText, 1);
    vi.advanceTimersByTime(100);
    expect([file.text, file.isUnsaved, file.canUndo]).toEqual(["[1]", true, true]);
    expect(readText).not.toHaveBeenCalled();

    vi.advanceTimersByTime(20);
    expect(file.text).toBe("[12]");
    vi.advanceTimersByTime(1000);
    expect(readText).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
});

test("takes the typing first when an undo or a save comes before the pause", async () => {
    const writtenTexts = mockDisk("[1]", "{}");
    const file = await readOpenFile(PATH);
    file.view = "both";

    file.typeText(() => "[12]", 1);
    file.undo();
    expect([file.text, file.isUnsaved]).toEqual(["[1]", false]);
    file.redo();
    expect(file.text).toBe("[12]");

    file.typeText(() => "[123]", 2);
    await file.save();
    expect(writtenTexts).toEqual(["[123]"]);
    expect(file.isUnsaved).toBe(false);
});

test("brings the JSON on screen beside the form, and leaves other views as they are", () => {
    const file = new OpenFile(readJson("{}"), null);
    file.showJson();
    expect(file.view).toBe("both");
    file.view = "json";
    file.showJson();
    expect(file.view).toBe("json");
});
