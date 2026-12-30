import { expect, test } from "vitest";
import { readClip, splitClip } from "../document/clip";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeSettings, resolveShape } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import type { ListValue, ObjectValue } from "../document/value";
import { applyAddition, buildAddition, buildDuplicate, buildPasted } from "./addition";
import type { Addition } from "./addition";
import type { EntryHolder } from "./entry-settings";
import { getItemType } from "./item-type";

function getRoot({ root }: JastriDocument): ObjectValue | ListValue {
    if (root.kind !== "object" && root.kind !== "list") {
        throw new Error("The root must be an object or list.");
    }
    return root;
}

function buildHolder(document: JastriDocument): EntryHolder {
    const { rootShape: shape, templates, itemShapes } = document.schema;
    const container = getRoot(document);
    const listType = container.kind === "list" ? getItemType(container, shape, templates) : undefined;
    return { container, shape, listType, templates, itemShapes };
}

function add(document: JastriDocument, index: number, addition: Addition): JastriDocument {
    return applyAddition(document, getRoot(document), index, addition);
}

function readRows(document: JastriDocument): unknown {
    return JSON.parse(writeJson(document));
}

test("adds a blank value with a free name to an object", () => {
    const document = buildDocument(readJson('{ "new_field": 1 }'));
    const added = add(document, 1, buildAddition(buildHolder(document), "text"));
    expect(Object.values(readRows(added) as object)).toEqual([1, ""]);
    expect(new Set(Object.keys(readRows(added) as object)).size).toBe(2);
});

test("gives a new item of a mixed list the settings of the last one, when the type is the same", () => {
    const document = buildDocument(readJson('[1, "red"]'));
    const root = getRoot(document);
    const lastId = root.kind === "list" ? root.items[1].value.id : 0;
    const choice = changeSettings(document, lastId, { textType: "choice", options: ["red", "blue"] });

    const same = buildAddition(buildHolder(choice), "choice");
    expect(resolveShape(add(choice, 2, same), same.fields[0].value.id).options).toEqual(["red", "blue"]);

    const other = buildAddition(buildHolder(choice), "multiline");
    const { textType, options } = resolveShape(add(choice, 2, other), other.fields[0].value.id);
    expect([textType, options]).toEqual(["multiline", undefined]);
});

test("makes a list of one type mixed with an item of another type", () => {
    const document = buildDocument(readJson('["red"]'));
    const added = add(document, 1, buildAddition(buildHolder(document), "number"));
    expect(readRows(added)).toEqual(["red", 0]);
    expect(buildHolder(added).listType).toBe("mixed");
});

test("adds a copy of a template that stays linked to it", () => {
    const document = buildDocument(readJson('{ "best": { "name": "Pie" } }'));
    const root = getRoot(document);
    const bestId = root.kind === "object" ? root.fields[0].value.id : 0;
    const made = makeTemplate(document, bestId, "Dish");
    const [template] = made.schema.templates;

    const addition = buildAddition(buildHolder(made), template);
    const added = add(made, 1, addition);
    expect(resolveShape(added, addition.fields[0].value.id)).toBe(resolveShape(added, bestId));
});

test("duplicates a field under another name, with its settings", () => {
    const document = buildDocument(readJson('{ "port": 80 }'));
    const root = getRoot(document);
    const [entry] = root.kind === "object" ? root.fields : root.items;
    const limited = changeSettings(document, entry.value.id, { maximum: "90" });

    const addition = buildDuplicate(getRoot(limited), entry);
    const added = add(limited, 1, addition);
    expect(Object.values(readRows(added) as object)).toEqual([80, 80]);
    expect(resolveShape(added, addition.fields[0].value.id).maximum).toBe("90");
});

test("pastes the pieces of a file in order, at a place", () => {
    const object = buildDocument(readJson('{ "a": 1, "z": 9 }'));
    const fields = splitClip(readClip('"a": 2, "b": 3'), "object");
    const pasted = readRows(add(object, 1, buildPasted(getRoot(object), fields))) as object;
    expect(Object.values(pasted)).toEqual([1, 2, 3, 9]);
    expect(Object.keys(pasted)).toHaveLength(4);

    const list = buildDocument(readJson("[1, 9]"));
    const items = splitClip(readClip("2, 3"), "list");
    expect(readRows(add(list, 1, buildPasted(getRoot(list), items)))).toEqual([1, 2, 3, 9]);
});
