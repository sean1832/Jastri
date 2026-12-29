import { expect, test } from "vitest";
import { applyClipSettings, buildClip, readClip, splitClip, writeClip } from "./clip";
import type { Clip } from "./clip";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { addField, addItem, changeFieldSettings, changeSettings, resolveShape } from "./edits";
import { readJson, writeJson } from "./json";
import { makeMixedList } from "./shape-home";
import { makeTemplate, renameTemplate } from "./template-edits";
import { copyValue } from "./value";
import type { JsonValue } from "./value";

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

/** Value that some keys and item numbers lead to. */
function findAt({ root }: JastriDocument, ...steps: (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const entries = value.kind === "group" ? value.fields : value.kind === "list" ? value.items : [];
        const entry = entries.find((other, index) => ("key" in other ? other.key === step : index === step));
        if (entry === undefined) {
            throw new Error(`The document must hold ${step}.`);
        }
        value = entry.value;
    }
    return value;
}

function clipAt(document: JastriDocument, ...steps: (string | number)[]): Clip {
    const clip = buildClip(document, findAt(document, ...steps).id);
    if (clip === undefined) {
        throw new Error("The document must hold the value.");
    }
    return clip;
}

function pasteField(document: JastriDocument, groupId: number, key: string, clip: Clip): JastriDocument {
    const value = copyValue(clip.value);
    return applyClipSettings(addField(document, groupId, 0, key, value), value.id, clip);
}

function pasteItem(document: JastriDocument, listId: number, clip: Clip): JastriDocument {
    const value = copyValue(clip.value);
    return applyClipSettings(addItem(document, listId, 0, value), value.id, clip);
}

test("writes the key and the value, without comments and the indentation of its place", () => {
    const file = readDocument(
        '{\n  "a": {\n    "server": {\n      "port": 1.0, // fixed\n      "on": true\n    }\n  }\n}',
    );
    const clip = clipAt(file, "a", "server");
    expect(clip.key).toBe("server");
    const value = '{\n  "port": 1.0,\n  "on": true\n}';
    expect(writeClip(clip, "  ")).toBe(`"server": ${value}`);
    expect(writeClip({ ...clip, key: undefined }, "  ")).toBe(value);
    expect(writeClip({ ...clip, key: 'a "b"' }, "  ")).toBe(`"a \\"b\\"": ${value}`);
});

test("has no key for an item, and no clip for an unknown id", () => {
    const file = readDocument('["x"]');
    expect(clipAt(file, 0).key).toBeUndefined();
    expect(buildClip(file, -1)).toBeUndefined();
});

test("takes the settings of a field and of the fields inside it along", () => {
    const file = readDocument('{ "event": { "day": "2026-01-01" }, "other": {} }');
    const dated = changeSettings(file, findAt(file, "event", "day").id, { textType: "dateTime" });
    const pasted = pasteField(dated, findAt(dated, "other").id, "event", clipAt(dated, "event"));

    expect(resolveShape(pasted, findAt(pasted, "other", "event", "day").id).textType).toBe("dateTime");
    expect(resolveShape(pasted, findAt(pasted, "event", "day").id).textType).toBe("dateTime");
});

test("keeps the settings of a value that is gone from the document", () => {
    const file = readDocument('{ "color": "#fff" }');
    const clip = clipAt(changeSettings(file, findAt(file, "color").id, { textType: "color" }), "color");
    const other = readDocument("{}");
    const pasted = pasteField(other, other.root.id, "color", clip);
    expect(resolveShape(pasted, findAt(pasted, "color").id).textType).toBe("color");
});

test("leaves the settings that a list shares alone", () => {
    const file = readDocument('{ "color": "#fff", "names": ["a", "b"] }');
    const colored = changeSettings(file, findAt(file, "color").id, { textType: "color" });
    const pasted = pasteItem(colored, findAt(colored, "names").id, clipAt(colored, "color"));

    expect(pasted.schema).toEqual(colored.schema);
    expect(writeJson(pasted)).toBe('{ "color": "#fff", "names": ["#fff", "a", "b"] }');
});

test("gives an empty list the settings of its first item", () => {
    const file = readDocument('{ "color": "#fff", "names": [] }');
    const colored = changeSettings(file, findAt(file, "color").id, { textType: "color" });
    const pasted = pasteItem(colored, findAt(colored, "names").id, clipAt(colored, "color"));
    expect(resolveShape(pasted, findAt(pasted, "names", 0).id).textType).toBe("color");
});

test("keeps the template of an item that is pasted into a group", () => {
    const file = readDocument('{ "dishes": [{ "name": "Pie" }], "best": {} }');
    const menu = makeTemplate(file, findAt(file, "dishes", 0).id, "Dish");
    const pasted = pasteField(menu, findAt(menu, "best").id, "pie", clipAt(menu, "dishes", 0));
    expect(pasted.schema.rootShape.fields?.get("best")?.fields?.get("pie")).toEqual({ templateKey: "Dish" });
});

test("never changes a template by pasting an item into its list", () => {
    const file = readDocument('{ "dishes": [{ "name": "Pie" }], "extra": { "name": "x" } }');
    const menu = makeTemplate(file, findAt(file, "dishes", 0).id, "Dish");
    const colored = changeSettings(menu, findAt(menu, "extra", "name").id, { textType: "color" });
    const pasted = pasteItem(colored, findAt(colored, "dishes").id, clipAt(colored, "extra"));
    expect(pasted.schema).toEqual(colored.schema);
});

test("keeps a template that was renamed after the copy", () => {
    const file = readDocument('{ "dish": { "name": "Pie" } }');
    const menu = makeTemplate(file, findAt(file, "dish").id, "Dish");
    const renamed = renameTemplate(menu, "Dish", "Meal");
    const pasted = pasteField(renamed, renamed.root.id, "second", clipAt(menu, "dish"));
    expect(pasted.schema.rootShape.fields?.get("second")).toEqual({ templateKey: "Dish" });
});

test("drops the template of another file and keeps its settings, even when both have the same key", () => {
    const file = readDocument('{ "dish": { "day": "2026-01-01" } }');
    const dated = changeSettings(file, findAt(file, "dish", "day").id, { textType: "dateTime" });
    const clip = clipAt(makeTemplate(dated, findAt(dated, "dish").id, "Dish"), "dish");
    const otherFile = readDocument('{ "dish": { "day": "x" } }');
    const other = makeTemplate(otherFile, findAt(otherFile, "dish").id, "Dish");
    const pasted = pasteField(other, other.root.id, "second", clip);

    expect(pasted.schema.templates).toEqual(other.schema.templates);
    expect(pasted.schema.rootShape.fields?.get("second")?.templateKey).toBeUndefined();
    expect(resolveShape(pasted, findAt(pasted, "second", "day").id).textType).toBe("dateTime");
});

test("gives each item of a pasted mixed list its own settings", () => {
    const file = readDocument('{ "mix": ["#fff", 1], "other": {} }');
    const mixed = makeMixedList(file, findAt(file, "mix").id);
    const colored = changeSettings(mixed, findAt(mixed, "mix", 0).id, { textType: "color" });
    const pasted = pasteField(colored, findAt(colored, "other").id, "mix", clipAt(colored, "mix"));

    expect(resolveShape(pasted, findAt(pasted, "other", "mix", 0).id).textType).toBe("color");
    expect(resolveShape(pasted, findAt(pasted, "mix", 0).id).textType).toBe("color");
    expect(pasted.schema.itemShapes.size).toBe(2);
});

test("changes no settings for a value from outside", () => {
    const file = readDocument('{ "a": 1 }');
    const pasted = pasteField(file, file.root.id, "b", readClip('{ "c": [1, "x"] }'));
    expect(pasted.schema).toBe(file.schema);
});

/** What a text adds to a group or list: the keys, and the JSON of the values. */
function split(text: string, containerKind: "group" | "list"): (string | undefined)[][] {
    return splitClip(readClip(text), containerKind).map((clip) => [
        clip.key,
        writeClip({ ...clip, key: undefined }, "  "),
    ]);
}

test("reads fields without braces, with a trailing comma and comments", () => {
    const fields = [
        ["port", "80"],
        ["host", '"x"'],
    ];
    expect(split('"port": 80, "host": "x"', "group")).toEqual(fields);
    expect(split('  "port": 80, // fixed\n  "host": "x", // later', "group")).toEqual(fields);
    expect(split('"a\\"b": 1', "group")).toEqual([['a"b', "1"]]);
});

test("reads items without brackets", () => {
    expect(split('1, "x",', "list")).toEqual([
        [undefined, "1"],
        [undefined, '"x"'],
    ]);
    expect(split('"http://x", 2', "list")).toHaveLength(2);
});

test("keeps the brackets of a piece where its parts do not fit", () => {
    expect(split('"port": 80, "host": "x"', "list")).toEqual([[undefined, '{"port": 80, "host": "x"}']]);
    expect(split("1, 2", "group")).toEqual([[undefined, "[1, 2]"]]);
});

test("does not split a whole value", () => {
    expect(split('{ "port": 80, "host": "x" }', "group")).toEqual([[undefined, '{ "port": 80, "host": "x" }']]);
    expect(split("[1, 2]", "list")).toEqual([[undefined, "[1, 2]"]]);
    expect(split('"text"', "group")).toEqual([[undefined, '"text"']]);
});

test("tells what is wrong with the text as it was typed", () => {
    expect(() => readClip("hello")).toThrow("Line 1 must have a value");
    expect(() => readClip("// nothing")).toThrow("Line 1 must have a value");
    expect(() => readClip('"port": 80,\n"host" "x"')).toThrow("Line 2");
    expect(() => readClip('"server": {')).toThrow("Line 1");
});

test("takes the label of a field along only to the same key", () => {
    const file = readDocument('{ "port": 80, "server": {} }');
    const port = findAt(file, "port").id;
    const labelled = changeSettings(changeFieldSettings(file, port, { label: "Port" }), port, { minimum: "1" });
    const clip = clipAt(labelled, "port");
    const server = findAt(file, "server").id;

    const same = pasteField(labelled, server, "port", clip);
    expect(resolveShape(same, findAt(same, "server", "port").id)).toEqual({ label: "Port", minimum: "1" });
    const other = pasteField(labelled, file.root.id, "port_2", clip);
    expect(resolveShape(other, findAt(other, "port_2").id)).toEqual({ minimum: "1" });
});

test("takes the label along with the link to a template", () => {
    const file = readDocument('{ "special": { "name": "Pie" }, "menu": {} }');
    const { id } = findAt(file, "special");
    const linked = makeTemplate(changeFieldSettings(file, id, { label: "Special" }), id, "Dish");
    const pasted = pasteField(linked, findAt(file, "menu").id, "special", clipAt(linked, "special"));
    const menuShape = pasted.schema.rootShape.fields?.get("menu");
    expect(menuShape?.fields?.get("special")).toEqual({ label: "Special", templateKey: "Dish" });
});

test("takes the description of a field along to another key, but not to an item", () => {
    const file = readDocument('{ "port": 80, "ports": [] }');
    const port = findAt(file, "port").id;
    const limited = changeSettings(file, port, { minimum: "1" });
    const described = changeFieldSettings(limited, port, { label: "Port", description: "Above 1023" });
    const clip = clipAt(described, "port");

    const field = pasteField(described, file.root.id, "port_2", clip);
    expect(resolveShape(field, findAt(field, "port_2").id)).toEqual({ description: "Above 1023", minimum: "1" });
    const item = pasteItem(described, findAt(file, "ports").id, clip);
    expect(resolveShape(item, findAt(item, "ports", 0).id)).toEqual({ minimum: "1" });
});
