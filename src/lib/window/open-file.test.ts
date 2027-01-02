import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import type { FileErrorKind, Stamp, TextFile } from "../disk/text-file";
import { changeSettings, replaceValue } from "../document/edits";
import { JsonError, readJson, writeJson } from "../document/json";
import { toggleLock } from "../document/lock";
import { readSchema, writeSchema } from "../document/schema";
import { findShape } from "../document/shape";
import type { TextType } from "../document/shape";
import { makeMixedList } from "../document/shape-home";
import { deleteTemplate, makeTemplate } from "../document/template-edits";
import type { JsonValue } from "../document/value";
import { buildNewFile, readOpenFile, OpenFile } from "./open-file.svelte";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const stamp = { modifiedMicroseconds: 5, sizeBytes: 9 };

/** Pretend disk that holds one data file and no sidecar. */
function mockFile(file: TextFile): void {
    mockIPC((_command, values) => {
        const { path } = values as { path: string };
        if (path.endsWith(".jastri")) {
            throw { kind: "notFound" };
        }
        return file;
    });
}

test("opens a file with its exact text and its place on disk", async () => {
    mockFile({ text: "[1.0, 2]\r\n", encoding: "utf8WithMark", stamp });

    const file = await readOpenFile("D:\\cafe\\menu.json");

    expect(file.name).toBe("menu.json");
    expect(writeJson(file.document)).toBe("[1.0, 2]\r\n");
    expect(file.place).toEqual({ path: "D:\\cafe\\menu.json", encoding: "utf8WithMark", stamp });
});

test("refuses a file that is not JSON", async () => {
    mockFile({ text: "hello", encoding: "utf8", stamp });
    await expect(readOpenFile("notes.txt")).rejects.toThrow(JsonError);
});

test("starts a new file with an empty object and no place on disk", () => {
    const file = buildNewFile([]);
    expect(file.name).toBe("Untitled-1");
    expect(file.place).toBeNull();
    expect(writeJson(file.document)).toBe("{}\n");
});

test("gives a new file the lowest number that is free", () => {
    expect(buildNewFile(["menu.json", "Untitled-1", "Untitled-3"]).name).toBe("Untitled-2");
});

test("opens the short objects and lists at the top of a file", () => {
    const text = `{"seo": {"deep": {}}, "tags": [1], "long": [${"1,".repeat(50)}1], "title": "x"}`;
    const file = new OpenFile(readJson(text), null);
    const { root } = file.document;
    const openKeys = root.kind === "object" ? root.fields.filter(({ value }) => file.openIds.has(value.id)) : [];

    expect(openKeys.map(({ key }) => key)).toEqual(["seo", "tags"]);
    expect(file.openIds.size).toBe(2); // not the object inside seo
});

test("undoes and redoes an edit", () => {
    const file = new OpenFile(readJson("[1.0]"), null);
    expect(file.canUndo).toBe(false);
    editRoot(file, "[2]");

    file.undo();
    expect(writeJson(file.document)).toBe("[1.0]");
    expect(file.isUnsaved).toBe(false);
    expect([file.canUndo, file.canRedo]).toEqual([false, true]);

    file.redo();
    expect(writeJson(file.document)).toBe("[2]");
    expect([file.canUndo, file.canRedo]).toEqual([true, false]);
});

test("finds problems when it opens, and again only when asked", () => {
    const file = new OpenFile(readJson('{"a": 1, "a": 2}'), null);
    expect(file.problemList.problems.length).toBe(1);
    editRoot(file, '{"a": 1}');
    expect(file.problemList.problems.length).toBe(1);
    file.checkProblems();
    expect(file.problemList).toEqual({ content: file.document, problems: [] });
});

test("is unsaved after a change of text type, until it is undone", () => {
    const file = new OpenFile(readJson('"2026-12-28"'), null);
    file.edit(changeSettings(file.document, file.document.root.id, { textType: "dateTime" }));
    expect(file.document.schema.rootShape.textType).toBe("dateTime");
    expect(file.isUnsaved).toBe(true);

    file.undo();
    expect(file.document.schema.rootShape.textType).toBeUndefined();
    expect(file.isUnsaved).toBe(false);
});

test("changes a lookup while its text is typed, and takes both back with one undo", () => {
    const file = new OpenFile(readJson('{ "lines": [{ "name": "Tea", "price": 3 }], "total": 0 }'), null);
    const { root } = file.document;
    if (root.kind !== "object" || root.fields[0].value.kind !== "list") {
        throw new Error("The sample must be an object with a list first.");
    }
    const line = root.fields[0].value.items[0].value;
    if (line.kind !== "object") {
        throw new Error("The item must be an object.");
    }
    const readFormula = (): string | undefined => findShape(file.document.schema.rootShape, ["total"])?.formula;
    file.edit(changeSettings(file.document, root.fields[1].value.id, { formula: 'lines[name: "Tea"].price * 2' }));
    expect(writeJson(file.document)).toContain('"total": 6');

    const { id } = line.fields[0].value;
    for (const text of ["Teap", "Teapot"]) {
        file.edit(replaceValue(file.document, id, { kind: "text", id, text }), 1);
    }
    expect(readFormula()).toBe('lines[name: "Teapot"].price * 2');
    expect(writeJson(file.document)).toContain('"total": 6');

    file.undo();
    expect(readFormula()).toBe('lines[name: "Tea"].price * 2');
    expect(writeJson(file.document)).toContain('"name": "Tea"');
});

// ============ saving ============

const PATH = "D:\\cafe\\menu.json";

/** One file on a pretend disk, with the same rules as the Rust commands. */
class PretendDisk {
    text: string | null;
    sidecarWriteCount = 0;
    /** Refusal of the sidecar by the system, such as `permissionDenied`. */
    sidecarErrorKind: FileErrorKind | null = null;
    writeCount = 0;
    writtenEncoding: unknown = null;
    private revision = 1;
    private storedSidecarText: string | null = null;
    private sidecarRevision = 1;

    constructor(text: string) {
        this.text = text;
        mockIPC((command, values) => this.answer(command, values as Record<string, unknown>));
    }

    changeOutside(text: string | null): void {
        this.text = text;
        this.revision += 1;
    }

    get sidecarText(): string | null {
        return this.storedSidecarText;
    }

    set sidecarText(text: string | null) {
        this.storedSidecarText = text;
        this.sidecarRevision += 1;
    }

    private get stamp(): Stamp {
        return { modifiedMicroseconds: this.revision, sizeBytes: this.text?.length ?? 0 };
    }

    private answer(command: string, values: Record<string, unknown>): unknown {
        if (values.path === `${PATH}.jastri`) {
            return this.answerSidecar(command, values);
        }
        const expectedStamp = values.expectedStamp as Stamp | null | undefined;
        const isStampNeeded = command !== "write_text_file" || expectedStamp !== null;
        if (this.text === null && isStampNeeded) {
            throw { kind: "notFound" };
        }
        switch (command) {
            case "read_text_file":
                return { text: this.text, encoding: "utf16LittleEndian", stamp: this.stamp };
            case "read_stamp":
                return this.stamp;
            case "write_text_file":
                if (expectedStamp && expectedStamp.modifiedMicroseconds !== this.revision) {
                    throw { kind: "changedOnDisk" };
                }
                this.writtenEncoding = values.encoding;
                this.changeOutside(values.text as string);
                this.writeCount += 1;
                return this.stamp;
            default:
                throw new Error(`unexpected command ${command}`);
        }
    }

    private answerSidecar(command: string, values: Record<string, unknown>): unknown {
        if (this.sidecarErrorKind !== null) {
            throw { kind: this.sidecarErrorKind };
        }
        const expectedStamp = values.expectedStamp as Stamp | null | undefined;
        const isStampNeeded = command !== "write_text_file" || expectedStamp !== null;
        if (this.sidecarText === null && isStampNeeded) {
            throw { kind: "notFound" };
        }
        if (command === "write_text_file") {
            if (expectedStamp && expectedStamp.modifiedMicroseconds !== this.sidecarRevision) {
                throw { kind: "changedOnDisk" };
            }
            this.sidecarText = values.text as string;
            this.sidecarWriteCount += 1;
        }
        const sidecarStamp = { modifiedMicroseconds: this.sidecarRevision, sizeBytes: 9 };
        if (command === "read_text_file") {
            return { text: this.sidecarText, encoding: "utf8", stamp: sidecarStamp };
        }
        return sidecarStamp;
    }
}

// ============ sidecar ============

const DATE_SIDECAR = '{ "properties": { "opened": { "x-input": "date-time" } } }';

function findOpenedType(file: OpenFile): TextType | undefined {
    return findShape(file.document.schema.rootShape, ["opened"])?.textType;
}

test("opens a file with the field types of its sidecar", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;

    const file = await readOpenFile(PATH);

    expect(findOpenedType(file)).toBe("dateTime");
    expect(file.sidecar.kind).toBe("read");
    expect(file.isUnsaved).toBe(false);
    expect(file.canUndo).toBe(false);
});

test("opens a file without a sidecar and says nothing", async () => {
    new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    expect(file.sidecar).toEqual({ kind: "missing" });
});

test.each([
    ["{", "menu.json.jastri must be valid JSON. Line 1 "],
    ["[]", "menu.json.jastri must be a schema file. Schema must be an object."],
])("opens the data when the sidecar holds %s, and says why", async (sidecarText, message) => {
    const disk = new PretendDisk("[1]");
    disk.sidecarText = sidecarText;

    const file = await readOpenFile(PATH);

    expect(writeJson(file.document)).toBe("[1]");
    expect(file.sidecar).toMatchObject({ kind: "unreadable", errorMessage: expect.stringContaining(message) });
});

test("opens the data when the system refuses to read the sidecar", async () => {
    const disk = new PretendDisk("[1]");
    disk.sidecarErrorKind = "permissionDenied";
    const file = await readOpenFile(PATH);
    expect(writeJson(file.document)).toBe("[1]");
    expect(file.sidecar.kind).toBe("unreadable");
});

test("takes the field types of the sidecar when it reloads, as one undo step with the data", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    disk.changeOutside('{"opened": "2026-12-29"}');
    disk.sidecarText = DATE_SIDECAR;

    await file.reload();
    expect(findOpenedType(file)).toBe("dateTime");

    file.undo();
    expect(findOpenedType(file)).toBeUndefined();
    expect(writeJson(file.document)).toBe('{"opened": "2026-12-28"}');
});

test("keeps its field types when the sidecar cannot be read on reload", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);

    disk.sidecarText = "{";
    await file.reload();
    expect(findOpenedType(file)).toBe("dateTime");
    expect(file.sidecar.kind).toBe("unreadable");

    disk.sidecarText = DATE_SIDECAR;
    await file.reload();
    expect(file.sidecar.kind).toBe("read");
});

const DATE_SCHEMA = writeSchema(readSchema(DATE_SIDECAR));

function setOpenedType(file: OpenFile, textType: TextType | undefined): void {
    const { root } = file.document;
    if (root.kind !== "object") {
        throw new Error("Root must be an object.");
    }
    file.edit(changeSettings(file.document, root.fields[0].value.id, { textType }));
}

test("writes a new sidecar and leaves unchanged data alone", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    setOpenedType(file, "dateTime");
    expect(file.isUnsaved).toBe(true);

    await file.save();
    await file.saveSidecar();

    expect(disk.writeCount).toBe(0);
    expect(disk.sidecarText).toBe(DATE_SCHEMA);
    expect(file.isUnsaved).toBe(false);
    expect(findOpenedType(await readOpenFile(PATH))).toBe("dateTime");
});

test("keeps a lock in the sidecar, and takes it back with one undo", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    file.edit(toggleLock(file.document));
    expect([file.isLocked, file.isUnsaved]).toEqual([true, true]);

    await file.save();
    await file.saveSidecar();

    expect(disk.sidecarText).toContain('"x-locked": true');
    expect(disk.writeCount).toBe(0);
    expect((await readOpenFile(PATH)).isLocked).toBe(true);
    file.undo();
    expect([file.isLocked, file.isUnsaved]).toEqual([false, true]);
});

test("keeps a template in the sidecar", async () => {
    const disk = new PretendDisk('[{"name": "Pie"}]');
    const file = await readOpenFile(PATH);
    const { root } = file.document;
    const itemId = root.kind === "list" ? root.items[0].value.id : root.id;
    file.edit(makeTemplate(file.document, itemId, "Dish"));
    expect(file.isUnsaved).toBe(true);

    await file.save();
    await file.saveSidecar();
    expect(disk.writeCount).toBe(0);
    expect(file.isUnsaved).toBe(false);

    const { schema } = (await readOpenFile(PATH)).document;
    expect(schema.templates).toMatchObject([{ key: "Dish", name: "Dish" }]);
    expect(schema.rootShape.itemTemplateKey).toBe("Dish");
});

test("writes the sidecar again only after another change of settings", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    await file.saveSidecar();
    expect(disk.sidecarWriteCount).toBe(0);

    setOpenedType(file, "multiline");
    await file.saveSidecar();
    setOpenedType(file, undefined);
    await file.saveSidecar();
    expect(disk.sidecarWriteCount).toBe(2);
    expect(disk.sidecarText).not.toContain("x-input");
});

test("creates no sidecar without settings", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    setOpenedType(file, "dateTime");
    setOpenedType(file, undefined);
    expect(file.isUnsaved).toBe(false);

    await file.saveSidecar();
    expect(disk.sidecarText).toBeNull();
});

test("asks for no sidecar for an item type alone, and saves it in one that is there", async () => {
    const disk = new PretendDisk('{"tags": []}');
    const file = await readOpenFile(PATH);
    setTagKind(file);
    expect(file.isUnsaved).toBe(false);

    disk.sidecarText = "{}";
    const withSidecar = await readOpenFile(PATH);
    setTagKind(withSidecar);
    expect(withSidecar.isUnsaved).toBe(true);
    await withSidecar.saveSidecar();
    expect(disk.sidecarText).toContain("string");
});

test("asks for a sidecar for a mixed list whose items all have one type", async () => {
    new PretendDisk('{"tags": ["a"]}');
    const file = await readOpenFile(PATH);
    const { root } = file.document;
    const tags = root.kind === "object" ? root.fields[0].value : root;
    file.edit(makeMixedList(file.document, tags.id));
    expect(file.isSidecarUnsaved).toBe(true);
});

function setTagKind(file: OpenFile): void {
    const { root } = file.document;
    const tags = root.kind === "object" ? root.fields[0].value : root;
    file.edit(changeSettings(file.document, tags.id, { itemKind: "text" }));
}

test("saves new hashes with every change of data, and keeps the settings of the items", async () => {
    const disk = new PretendDisk('{"tags": ["#fff", 1]}');
    const file = await readOpenFile(PATH);
    const color = findTag(file, 0);
    file.edit(changeSettings(file.document, color.id, { textType: "color" }));
    await file.saveSidecar();
    expect(file.isUnsaved).toBe(false);

    file.edit(replaceValue(file.document, color.id, { kind: "text", id: color.id, text: "#000" }));
    expect(file.isSidecarUnsaved).toBe(true);
    await file.save();
    await file.saveSidecar();
    expect(file.isUnsaved).toBe(false);

    const reopened = await readOpenFile(PATH);
    expect(reopened.document.schema.itemShapes.get(findTag(reopened, 0).id)).toMatchObject({ textType: "color" });
    expect(reopened.resetKeys).toEqual([]);

    disk.text = '{"tags": ["#123", 1]}';
    const changed = await readOpenFile(PATH);
    expect(changed.document.schema.itemShapes.size).toBe(0);
    expect(changed.resetKeys).toEqual(["tags"]);
    expect(changed.isUnsaved).toBe(false);
});

test("matches the settings of items to the new content on reload, also without a sidecar", async () => {
    const disk = new PretendDisk('{"tags": ["#fff", 1]}');
    const file = await readOpenFile(PATH);
    file.edit(changeSettings(file.document, findTag(file, 0).id, { textType: "color" }));
    disk.text = '{"tags": [1, "#fff"]}';
    await file.reload();
    expect([...file.document.schema.itemShapes.keys()]).toEqual([findTag(file, 1).id]);
});

function findTag(file: OpenFile, index: number): JsonValue {
    const { root } = file.document;
    const tags = root.kind === "object" ? root.fields[0].value : root;
    return tags.kind === "list" ? tags.items[index].value : tags;
}

test("has no settings to save once the user chose not to save them", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    setOpenedType(file, "dateTime");
    file.sidecarChoice = "skip";
    expect(file.isUnsaved).toBe(false);

    await file.saveSidecar();
    expect(disk.sidecarText).toBeNull();
});

test.each([null, DATE_SIDECAR])("does not overwrite a sidecar written meanwhile, first %s", async (firstText) => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = firstText;
    const file = await readOpenFile(PATH);
    setOpenedType(file, "color");
    disk.sidecarText = "{}";

    await expect(file.saveSidecar()).rejects.toMatchObject({ kind: "changedOnDisk" });
    expect(disk.sidecarText).toBe("{}");
    expect(file.isUnsaved).toBe(true);
    expect(file.isSaving).toBe(false);

    await file.saveSidecar(true);
    expect(disk.sidecarText).toContain('"color"');
    expect(file.isUnsaved).toBe(false);
});

test("puts a deleted sidecar back on the next change", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    disk.sidecarText = null;
    setOpenedType(file, "color");

    await file.saveSidecar();
    expect(disk.sidecarText).toContain('"color"');
});

test("asks again before it replaces a sidecar that can no longer be read", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    expect(file.sidecarChoice).toBe("save");

    disk.sidecarText = "{";
    await file.reload();
    expect(file.sidecarChoice).toBe("ask");
    expect(file.isUnsaved).toBe(true); // its settings are only on screen

    await file.saveSidecar();
    expect(disk.sidecarText).toBe(DATE_SCHEMA);
});

test("writes a sidecar beside the new file on Save As", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = buildNewFile([]);
    editRoot(file, '{"opened": "2026-12-28"}');
    setOpenedType(file, "dateTime");
    disk.sidecarText = null;

    await file.saveSidecar();
    expect(disk.sidecarText).toBeNull(); // no place yet

    await file.saveAs(PATH);
    await file.saveSidecar();
    expect(disk.sidecarText).toBe(DATE_SCHEMA);
    expect(file.isUnsaved).toBe(false);
});

test("notices a sidecar changed by another program, and takes it without touching the data", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    await file.checkDisk();
    expect(file.sidecarChange).toBeNull();

    editRoot(file, '{"opened": "2027-01-01"}');
    disk.sidecarText = DATE_SIDECAR.replace("date-time", "color");
    await file.checkDisk();
    expect([file.outsideChange, file.sidecarChange]).toEqual([null, "changed"]);

    await file.reloadSidecar();
    expect(findOpenedType(file)).toBe("color");
    expect(writeJson(file.document)).toBe('{"opened": "2027-01-01"}');
    expect(file.sidecarChange).toBeNull();
    expect(file.isSidecarUnsaved).toBe(false);
    expect(file.isUnsaved).toBe(true); // the data still is

    file.undo();
    expect(findOpenedType(file)).toBe("dateTime");
});

test("adds no undo step when the changed sidecar cannot be read", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    disk.sidecarText = "{";
    await file.reloadSidecar();
    expect([file.sidecar.kind, findOpenedType(file), file.canUndo]).toEqual(["unreadable", "dateTime", false]);
});

test("notices a new sidecar", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    const file = await readOpenFile(PATH);
    disk.sidecarText = DATE_SIDECAR;
    await file.checkDisk();
    expect(file.sidecarChange).toBe("changed");
});

test("notices a repaired sidecar, and does not replace it unasked", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = "{";
    const file = await readOpenFile(PATH);
    disk.sidecarText = DATE_SIDECAR;
    setOpenedType(file, "color");
    await expect(file.saveSidecar()).rejects.toMatchObject({ kind: "changedOnDisk" });

    await file.checkDisk();
    expect(file.sidecarChange).toBe("changed");
    await file.reloadSidecar();
    expect([file.sidecar.kind, findOpenedType(file)]).toEqual(["read", "dateTime"]);
});

test("notices a deleted sidecar and puts it back on save", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = await readOpenFile(PATH);
    disk.sidecarText = null;

    await file.checkDisk();
    expect(file.sidecarChange).toBe("missing");
    expect(file.isUnsaved).toBe(true);

    await file.saveSidecar();
    expect(disk.sidecarText).toBe(DATE_SCHEMA);
    expect([file.sidecarChange, file.isUnsaved]).toEqual([null, false]);
});

test("forgets a sidecar that could not be read once it is deleted", async () => {
    const disk = new PretendDisk("[1]");
    disk.sidecarText = "{";
    const file = await readOpenFile(PATH);
    disk.sidecarText = null;
    await file.checkDisk();
    expect([file.sidecar.kind, file.sidecarChange, file.isUnsaved]).toEqual(["missing", null, false]);
});

test("finds the sidecar of a file that Save As replaced, and clears it only when told to", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = buildNewFile([]);

    await file.saveAs(PATH);
    expect(file.sidecarChange).toBe("changed");
    await file.saveSidecar();
    expect(disk.sidecarText).toBe(DATE_SIDECAR);

    await file.saveSidecar(true);
    expect(disk.sidecarText).not.toContain("x-input");
    expect(file.sidecarChange).toBeNull();
});

test("takes a sidecar with the same settings after Save As, and does not write it", async () => {
    const disk = new PretendDisk('{"opened": "2026-12-28"}');
    disk.sidecarText = DATE_SIDECAR;
    const file = buildNewFile([]);
    editRoot(file, '{"opened": "2026-12-28"}');
    setOpenedType(file, "dateTime");

    await file.saveAs(PATH);
    await file.saveSidecar();

    expect([file.sidecarChange, file.isUnsaved, disk.sidecarWriteCount]).toEqual([null, false, 0]);
});

// ============ edits and saves ============

function editRoot(file: OpenFile, text: string): void {
    file.edit(replaceValue(file.document, file.document.root.id, readJson(text).root));
}

test("is unsaved from an edit until the save", async () => {
    const disk = new PretendDisk("[1.0]\n");
    const file = await readOpenFile(PATH);
    expect(file.isUnsaved).toBe(false);

    editRoot(file, "[2.0]");
    expect(file.isUnsaved).toBe(true);

    await file.save();
    expect(file.isUnsaved).toBe(false);
    expect(disk.text).toBe("[2.0]\n");
    expect(disk.writtenEncoding).toBe("utf16LittleEndian"); // as it was read
});

test("does not write a file with nothing to save", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    file.edit(file.document);

    await file.save();

    expect(disk.writeCount).toBe(0);
});

test("saves twice in a row without taking its own save for an outside change", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);

    editRoot(file, "[2]");
    await file.save();
    await file.checkDisk();
    expect(file.outsideChange).toBeNull();

    editRoot(file, "[3]");
    await file.save();
    expect(disk.text).toBe("[3]");
});

test("keeps an edit made during a save as unsaved", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    editRoot(file, "[2]");

    const saving = file.save();
    editRoot(file, "[3]");
    await saving;

    expect(disk.text).toBe("[2]");
    expect(file.isUnsaved).toBe(true);
});

test("refuses to save over an outside change, until told to replace it", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    editRoot(file, "[2]");
    disk.changeOutside("[9]");

    await expect(file.save()).rejects.toMatchObject({ kind: "changedOnDisk" });
    expect(disk.text).toBe("[9]");
    expect(file.isUnsaved).toBe(true);
    expect(file.isSaving).toBe(false);

    await file.saveAs(PATH);
    expect(disk.text).toBe("[2]");
});

test("notices an outside change and reloads it", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    disk.changeOutside("[9]");

    await file.checkDisk();
    expect(file.outsideChange).toBe("changed");

    await file.reload();
    expect(writeJson(file.document)).toBe("[9]");
    expect(file.outsideChange).toBeNull();
    expect(file.isUnsaved).toBe(false);
});

test("keeps the settings when it reloads without a sidecar", async () => {
    const disk = new PretendDisk('"2026-12-28"');
    const file = await readOpenFile(PATH);
    file.edit(changeSettings(file.document, file.document.root.id, { textType: "dateTime" }));
    disk.changeOutside('"2026-12-29"');

    await file.reload();
    expect(writeJson(file.document)).toBe('"2026-12-29"');
    expect(file.document.schema.rootShape.textType).toBe("dateTime");
});

test("keeps the open content when the changed file is not JSON", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    disk.changeOutside("[9");

    await expect(file.reload()).rejects.toThrow(JsonError);
    expect(writeJson(file.document)).toBe("[1]");
});

test("notices a deleted file and puts it back on save", async () => {
    const disk = new PretendDisk("[1]");
    const file = await readOpenFile(PATH);
    disk.changeOutside(null);

    await file.checkDisk();
    expect(file.outsideChange).toBe("missing");

    await file.save();
    expect(disk.text).toBe("[1]");
    expect(file.outsideChange).toBeNull();
});

test("gives a new file its place on the first save", async () => {
    mockIPC((command, values) => {
        if (command === "read_text_file") {
            throw { kind: "notFound" }; // no sidecar there
        }
        expect(command).toBe("write_text_file");
        expect(values).toEqual({ path: PATH, text: "{}\n", encoding: "utf8", expectedStamp: null });
        return stamp;
    });
    const file = buildNewFile([]);

    await file.saveAs(PATH);

    expect(file.name).toBe("menu.json");
    expect(file.canSave).toBe(false);
});

/** File with a template made from its field "dish". */
function buildFileWithTemplate(): OpenFile {
    const file = new OpenFile(readJson('{ "dish": { "name": "Pie", "size": { "cm": 7 } } }'), null);
    const { root } = file.document;
    const dish = root.kind === "object" ? root.fields[0].value : root;
    file.edit(makeTemplate(file.document, dish.id, "Dish"));
    return file;
}

test("shows the data and a template, each as the user left it", () => {
    const file = buildFileWithTemplate();
    const [template] = file.document.schema.templates;
    file.selectedId = 5;
    file.scrollTop = 300;

    file.showTemplate(template.key);
    expect([file.templateKey, file.selectedId, file.scrollTop]).toEqual([template.key, null, 0]);
    expect(template.value.kind === "object" && file.openIds.has(template.value.fields[1].value.id)).toBe(true);
    file.selectedId = 8;

    file.showTemplate(null);
    expect([file.templateKey, file.selectedId, file.scrollTop]).toEqual([null, 5, 300]);
    file.showTemplate(template.key);
    expect(file.selectedId).toBe(8);
});

test("goes back to the data when the template on screen is gone", () => {
    const file = buildFileWithTemplate();
    const [{ key }] = file.document.schema.templates;

    file.showTemplate(key);
    file.edit(deleteTemplate(file.document, key));
    expect(file.templateKey).toBeNull();

    file.undo();
    expect(file.templateKey).toBeNull(); // the template is back, the page stays
    file.showTemplate(key);
    file.undo();
    expect([file.templateKey, file.document.schema.templates.length]).toEqual([null, 0]);
});

test("leaves the page of a template when the file is locked, and opens none", () => {
    const file = buildFileWithTemplate();
    file.showTemplate("Dish");
    expect(file.templateKey).toBe("Dish");

    file.edit(toggleLock(file.document));
    expect(file.templateKey).toBeNull();
    file.showTemplate("Dish");
    expect(file.templateKey).toBeNull();

    file.undo();
    file.showTemplate("Dish");
    expect(file.templateKey).toBe("Dish");
    file.redo();
    expect(file.templateKey).toBeNull();
});

test("brings the form back beside the JSON, and leaves other views as they are", () => {
    const file = new OpenFile(readJson("{}"), null);
    expect(file.view).toBe("form");

    file.showForm();
    expect(file.view).toBe("form");

    file.view = "json";
    file.showForm();
    expect(file.view).toBe("both");
});

test("updates a result in the same undo step as the edit, and leaves it alone on open", () => {
    const schema = readSchema('{ "properties": { "total": { "x-formula": "price * 2" } } }');
    const sidecar = { kind: "read", schema, encoding: "utf8", stamp } as const;
    const file = new OpenFile(readJson('{"price": 1, "total": 9}'), null, sidecar);
    expect(writeJson(file.document)).toBe('{"price": 1, "total": 9}');
    const { root } = file.document;
    const { id } = root.kind === "object" ? root.fields[0].value : root;
    file.edit(replaceValue(file.document, id, { kind: "number", id, text: "4" }), 1);
    file.edit(replaceValue(file.document, id, { kind: "number", id, text: "45" }), 1);
    expect(writeJson(file.document)).toBe('{"price": 45, "total": 90}');
    file.undo();
    expect(writeJson(file.document)).toBe('{"price": 1, "total": 9}');
    expect(file.canUndo).toBe(false);
});
