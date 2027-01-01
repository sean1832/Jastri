import { expect, test } from "vitest";
import { buildClip, readClip, splitClip } from "../document/clip";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeSettings, findValue, resolveShape } from "../document/edits";
import { fillIdentifiers } from "../document/identifiers";
import { readJson, writeJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import type { ListValue, ObjectValue } from "../document/value";
import { applyAddition, buildAddition, buildDuplicate, buildPasted, findStartId } from "./addition";
import type { Addition } from "./addition";
import type { EntryHolder } from "./entry-settings";
import { getFieldType } from "./field-types";
import type { FieldType } from "./field-types";
import { getItemType } from "./item-type";
import type { ItemType } from "./item-type";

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
    const added = add(document, 1, buildAddition(buildHolder(document), "text", 1));
    expect(Object.values(readRows(added) as object)).toEqual([1, ""]);
    expect(new Set(Object.keys(readRows(added) as object)).size).toBe(2);
});

test("gives a new item of a mixed list the settings of the last one, when the type is the same", () => {
    const document = buildDocument(readJson('[1, "red"]'));
    const root = getRoot(document);
    const lastId = root.kind === "list" ? root.items[1].value.id : 0;
    const choice = changeSettings(document, lastId, { textType: "choice", options: ["red", "blue"] });

    const same = buildAddition(buildHolder(choice), "choice", 2);
    expect(resolveShape(add(choice, 2, same), same.fields[0].value.id).options).toEqual(["red", "blue"]);

    const other = buildAddition(buildHolder(choice), "multiline", 2);
    const { textType, options } = resolveShape(add(choice, 2, other), other.fields[0].value.id);
    expect([textType, options]).toEqual(["multiline", undefined]);
});

test("takes the settings of the item above in the middle of a mixed list, and of the one below at the start", () => {
    const document = buildDocument(readJson('["red", 1, "small"]'));
    const root = getRoot(document);
    const ids = root.kind === "list" ? root.items.map(({ value }) => value.id) : [];
    const colors = changeSettings(document, ids[0], { textType: "choice", options: ["red", "blue"] });
    const choices = changeSettings(colors, ids[2], { textType: "choice", options: ["small", "large"] });
    const findOptions = (index: number): readonly string[] | undefined => {
        const addition = buildAddition(buildHolder(choices), "choice", index);
        return resolveShape(add(choices, index, addition), addition.fields[0].value.id).options;
    };

    expect(findOptions(0)).toEqual(["red", "blue"]);
    expect(findOptions(1)).toEqual(["red", "blue"]);
    expect(findOptions(2)).toBeUndefined();
    expect(findOptions(3)).toEqual(["small", "large"]);
});

test.each<[ItemType, FieldType]>([
    ["number", "number"],
    ["color", "color"],
    ["mixed", "color"],
])("gives a list without an item type the one that comes with its first item: %s", (itemType, type) => {
    const document = buildDocument(readJson("[]"));
    const addition = buildAddition(buildHolder(document), type, 0, itemType);
    const added = add(document, 0, addition);
    expect(buildHolder(added).listType).toBe(itemType);
    expect(getFieldType(addition.fields[0].value, resolveShape(added, addition.fields[0].value.id))).toBe(type);
});

test("adds a copy of a template that stays linked to it", () => {
    const document = buildDocument(readJson('{ "best": { "name": "Pie" } }'));
    const root = getRoot(document);
    const bestId = root.kind === "object" ? root.fields[0].value.id : 0;
    const made = makeTemplate(document, bestId, "Dish");
    const [template] = made.schema.templates;

    const addition = buildAddition(buildHolder(made), template, 1);
    const added = add(made, 1, addition);
    expect(resolveShape(added, addition.fields[0].value.id)).toBe(resolveShape(added, bestId));
});

test("starts a new copy past its ID", () => {
    const root = readJson('[{ "id": "", "name": "" }]');
    const list = buildDocument(root);
    const dish = list.root.kind === "list" ? list.root.items[0].value : list.root;
    const [id, name] = dish.kind === "object" ? dish.fields.map(({ value }) => value.id) : [];
    const typed = changeSettings(list, id, { textType: "identifier" });
    expect(findStartId(typed, dish)).toBe(name);
    expect(findStartId(list, dish)).toBe(id);
    expect(findStartId(typed, findValue(typed.root, name) ?? dish)).toBe(name);
});

test("gives a duplicate IDs of its own, and a pasted copy the old ones", () => {
    const list = buildDocument(readJson('[{ "id": "", "name": "Pie" }]'));
    const holder = getRoot(list);
    const [entry] = holder.kind === "list" ? holder.items : [];
    const id = entry.value.kind === "object" ? entry.value.fields[0].value.id : 0;
    const filled = fillIdentifiers(changeSettings(list, id, { textType: "identifier" }), entry.value.id);
    const root = getRoot(filled);
    const [first] = root.kind === "list" ? root.items : [];
    const duplicated = readRows(add(filled, 1, buildDuplicate(root, first))) as { id: string; name: string }[];
    expect(duplicated.map(({ name }) => name)).toEqual(["Pie", "Pie"]);
    expect(new Set(duplicated.map((dish) => dish.id)).size).toBe(2);

    const clip = buildClip(filled, first.value.id);
    const pasted = readRows(add(filled, 1, buildPasted(root, clip === undefined ? [] : [clip])));
    const pastedIds = (pasted as { id: string }[]).map((dish) => dish.id);
    expect(new Set(pastedIds).size).toBe(1);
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
