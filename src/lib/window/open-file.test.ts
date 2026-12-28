import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import type { FileErrorKind, Stamp, TextFile } from "../disk/text-file";
import { replaceValue, setTextType } from "../document/edits";
import { JsonError, readJson, writeJson } from "../document/json";
import { findShape } from "../document/shape";
import type { TextType } from "../document/shape";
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

test("starts a new file with an empty group and no place on disk", () => {
    const file = buildNewFile();
    expect(file.name).toBe("Untitled");
    expect(file.place).toBeNull();
    expect(writeJson(file.document)).toBe("{}\n");
});

test("opens the short groups and lists at the top of a file", () => {
    const text = `{"seo": {"deep": {}}, "tags": [1], "long": [${"1,".repeat(50)}1], "title": "x"}`;
    const file = new OpenFile(readJson(text), null);
    const { root } = file.document;
    const openKeys = root.kind === "group" ? root.fields.filter(({ value }) => file.openIds.has(value.id)) : [];

    expect(openKeys.map(({ key }) => key)).toEqual(["seo", "tags"]);
    expect(file.openIds.size).toBe(2); // not the group inside seo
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

test("undoes a change of text type, which leaves nothing to save", () => {
    const file = new OpenFile(readJson('"2026-12-28"'), null);
    file.edit(setTextType(file.document, file.document.root.id, "dateTime"));
    expect(file.document.rootShape.textType).toBe("dateTime");
    expect(file.isUnsaved).toBe(false);

    file.undo();
    expect(file.document.rootShape.textType).toBeUndefined();
});

// ============ saving ============

const PATH = "D:\\cafe\\menu.json";

/** One file on a pretend disk, with the same rules as the Rust commands. */
class PretendDisk {
    text: string | null;
    sidecarText: string | null = null;
    /** Refusal of the sidecar by the system, such as `permissionDenied`. */
    sidecarErrorKind: FileErrorKind | null = null;
    writeCount = 0;
    private revision = 1;

    constructor(text: string) {
        this.text = text;
        mockIPC((command, values) => this.answer(command, values as Record<string, unknown>));
    }

    changeOutside(text: string | null): void {
        this.text = text;
        this.revision += 1;
    }

    private get stamp(): Stamp {
        return { modifiedMicroseconds: this.revision, sizeBytes: this.text?.length ?? 0 };
    }

    private answer(command: string, values: Record<string, unknown>): unknown {
        if (values.path === `${PATH}.jastri`) {
            return this.answerSidecar(command);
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
                expect(values.encoding).toBe("utf16LittleEndian");
                this.changeOutside(values.text as string);
                this.writeCount += 1;
                return this.stamp;
            default:
                throw new Error(`unexpected command ${command}`);
        }
    }

    private answerSidecar(command: string): unknown {
        expect(command).toBe("read_text_file");
        if (this.sidecarErrorKind !== null) {
            throw { kind: this.sidecarErrorKind };
        }
        if (this.sidecarText === null) {
            throw { kind: "notFound" };
        }
        return { text: this.sidecarText, encoding: "utf8", stamp };
    }
}

// ============ sidecar ============

const DATE_SIDECAR = '{ "properties": { "opened": { "x-input": "date-time" } } }';

function findOpenedType(file: OpenFile): TextType | undefined {
    return findShape(file.document.rootShape, ["opened"])?.textType;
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
    ["[]", "menu.json.jastri must be a schema file. Schema must be a group."],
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
    file.edit(setTextType(file.document, file.document.root.id, "dateTime"));
    disk.changeOutside('"2026-12-29"');

    await file.reload();
    expect(writeJson(file.document)).toBe('"2026-12-29"');
    expect(file.document.rootShape.textType).toBe("dateTime");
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
        expect(command).toBe("write_text_file");
        expect(values).toEqual({ path: PATH, text: "{}\n", encoding: "utf8", expectedStamp: null });
        return stamp;
    });
    const file = buildNewFile();

    await file.saveAs(PATH);

    expect(file.name).toBe("menu.json");
    expect(file.canSave).toBe(false);
});
