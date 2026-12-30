import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { JsonError, readJson } from "../document/json";
import { buildClipboardText, readClipboardText } from "./row-clipboard";

const FILE = buildDocument(readJson('{ "server": { "port": 80 } }'));

test("gives back the value with its key while the clipboard still holds its text", () => {
    const server = FILE.root.kind === "object" ? FILE.root.fields[0].value : FILE.root;
    const text = buildClipboardText(FILE, server.id, "  ") ?? "";
    expect(text).toBe('"server": { "port": 80 }');
    expect(readClipboardText(text)).toMatchObject({ key: "server", value: server });

    const other = readClipboardText('{ "port": 81 }');
    expect(other.key).toBeUndefined();
    expect(other.value).toMatchObject({ kind: "object" });
});

test("copies a value without its key", () => {
    const server = FILE.root.kind === "object" ? FILE.root.fields[0].value : FILE.root;
    const text = buildClipboardText(FILE, server.id, "  ", true) ?? "";
    expect(text).toBe('{ "port": 80 }');
    expect(readClipboardText(text).key).toBeUndefined();
});

test("knows its own text after Windows changed the line endings", () => {
    const file = buildDocument(readJson('{\n  "server": {\n    "port": 80\n  }\n}'));
    const server = file.root.kind === "object" ? file.root.fields[0].value : file.root;
    const text = buildClipboardText(file, server.id, "  ") ?? "";
    expect(text).toContain("\n");
    expect(readClipboardText(text.replaceAll("\n", "\r\n")).key).toBe("server");
});

test("refuses text that is not JSON", () => {
    expect(() => readClipboardText("hello")).toThrow(JsonError);
});
