import { expect, test } from "vitest";
import { findFieldReferences } from "../formula/field-path";
import { readTokens } from "../formula/tokens";
import { findCopyFields, findFillableFields, renameCopyFields } from "./copy-fields";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readEditedText } from "./edited-text";
import {
    addItem,
    changeSettings,
    findRenameStart,
    moveEntry,
    removeEntry,
    renameField,
    replaceValue,
    resolveShape,
    retypeValue,
} from "./edits";
import type { Edit } from "./edits";
import { readJson, writeJson } from "./json";
import { minify } from "./spacing";
import { clearField } from "./missing-fields";
import { findProblems } from "./problems";
import { replaceInResults } from "./replace";
import { findFormulaDetails, findFormulaField, updateResults } from "./results";
import type { FormulaDetails, FormulaField, ObjectSettings } from "./results";
import { findSearchResults } from "./search";
import { EMPTY_SHAPE, EVERY_ITEM, findShape } from "./shape";
import type { Shape } from "./shape";
import type { Schema } from "./schema";
import { editTemplatePage } from "./template-page";
import type { Template } from "./template";
import { copyValue } from "./value";
import type { Entry, JsonValue } from "./value";

const ORDER = '{\n  "price": 12.5,\n  "quantity": 3, // boxes\n  "total": 37.5,\n  "tax": 3.75\n}\n';
const ORDER_SHAPE = buildShape({ total: "price * quantity", tax: "total * 0.1" });

function buildShape(formulas: Readonly<Record<string, string>>): Shape {
    return { fields: new Map(Object.entries(formulas).map(([key, formula]) => [key, { formula }])) };
}

function readDocument(json: string, rootShape: Shape = ORDER_SHAPE, templates: Template[] = []): JastriDocument {
    const document = buildDocument(readJson(json));
    return { ...document, schema: { ...document.schema, rootShape, templates } };
}

function readDishes(json: string): JastriDocument {
    const { root: value } = readJson('{ "price": 0, "count": 1, "total": 0 }');
    if (value.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const dish: Template = { key: "Dish", name: "Dish", value, shape: buildShape({ total: "price * count" }) };
    return readDocument(json, { itemTemplateKey: "Dish" }, [dish]);
}

function buildSettings({ rootShape, templates }: Schema): ObjectSettings {
    return { shape: rootShape, templates };
}

function edit(document: JastriDocument, change: Edit): JastriDocument {
    return updateResults(document, change(document));
}

function setNumber(document: JastriDocument, steps: readonly (string | number)[], text: string): JastriDocument {
    const { id } = findValue(document.root, steps);
    return edit(document, (current) => replaceValue(current, id, { kind: "number", id, text }));
}

function findValue(root: JsonValue, steps: readonly (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const entries: readonly Entry[] =
            value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
        const entry = entries.find((other, index) => ("key" in other ? other.key : index) === step);
        if (entry === undefined) {
            throw new Error(`The value must be there: ${steps.join(" > ")}.`);
        }
        value = entry.value;
    }
    return value;
}

function readTexts(document: JastriDocument, keys: readonly string[]): string[] {
    return keys.map((key) => {
        const value = findValue(document.root, [key]);
        return value.kind === "number" ? value.text : value.kind;
    });
}

function findMessages(document: JastriDocument): string[] {
    return findProblems(document).map(({ message }) => message);
}

// ============ updates ============

test("updates the formulas that use a changed field, also through other formulas", () => {
    const edited = setNumber(readDocument(ORDER), ["price"], "10");
    expect(writeJson(edited)).toBe(
        ORDER.replace("12.5", "10").replace("37.5", "30").replace('"tax": 3.75', '"tax": 3'),
    );
});

test("leaves a result alone when its formula uses nothing that changed", () => {
    const order = readDocument('{ "price": 2, "quantity": 3, "total": 99, "note": 1 }');
    expect(writeJson(setNumber(order, ["note"], "2"))).toBe('{ "price": 2, "quantity": 3, "total": 99, "note": 2 }');
});

test("keeps a result that is written in another way", () => {
    const order = readDocument('{ "price": 2, "quantity": 3, "total": 6.00 }');
    const { id } = findValue(order.root, ["price"]);
    const edited = edit(order, (current) => replaceValue(current, id, { kind: "number", id, text: "2.0" }));
    expect(writeJson(edited)).toBe('{ "price": 2.0, "quantity": 3, "total": 6.00 }');
});

test("calculates when a formula is set, and keeps the number when it is removed", () => {
    const order = readDocument('{ "a": 2, "b": 3, "c": 0 }', {});
    const { id } = findValue(order.root, ["c"]);
    const added = edit(order, (current) => changeSettings(current, id, { formula: "a + b" }));
    expect(writeJson(added)).toBe('{ "a": 2, "b": 3, "c": 5 }');
    const removed = edit(added, (current) => changeSettings(current, id, { formula: undefined }));
    expect(removed.root).toBe(added.root);
    expect(writeJson(setNumber(removed, ["a"], "9"))).toBe('{ "a": 9, "b": 3, "c": 5 }');
});

test("keeps the result while a used field is blank, and calculates again once it is filled in", () => {
    const order = readDocument(ORDER);
    const { id } = findValue(order.root, ["price"]);
    const blank = edit(order, (current) => replaceValue(current, id, { kind: "null", id }));
    expect(writeJson(blank)).toBe(ORDER.replace("12.5", "null"));
    expect(findMessages(blank)).toEqual(["total: 'price' must be filled in."]);
    expect(writeJson(setNumber(blank, ["price"], "2"))).toContain('"total": 6,');
});

test("puts the result back when something else changes it", () => {
    expect(writeJson(setNumber(readDocument(ORDER), ["total"], "1"))).toBe(ORDER);
    const order = readDocument(ORDER);
    const query = { text: "37", scope: "values", isCaseSensitive: false, isWholeWord: false } as const;
    const results = findSearchResults(order.root, query);
    expect(writeJson(edit(order, (current) => replaceInResults(current, query, results, "4").document))).toBe(ORDER);
});

test("keeps a value of another kind in a field with a formula", () => {
    const order = readDocument('{ "price": 2, "quantity": 3, "total": "soon" }');
    const edited = setNumber(order, ["price"], "4");
    expect(writeJson(edited)).toBe('{ "price": 4, "quantity": 3, "total": "soon" }');
    expect(findMessages(edited)).toEqual(["total must be 12, as its formula gives."]);
});

test("changes no result when a file is minified, a field moves, or the JSON is edited", () => {
    const order = readDocument('{ "price": 2, "quantity": 3, "total": 99 }');
    expect(writeJson(edit(order, minify))).toBe('{"price":2,"quantity":3,"total":99}');
    const { id } = findValue(order.root, ["price"]);
    expect(writeJson(edit(order, (current) => moveEntry(current, id, 2)))).toContain('"total": 99');
    expect(writeJson(readEditedText(order, '{ "price": 5, "quantity": 3, "total": 99 }'))).toContain('"total": 99');
});

test("returns the same document when there is no formula or nothing to change", () => {
    const plain = readDocument(ORDER, {});
    const changed = { ...plain, schema: { ...plain.schema, isLocked: true } };
    expect(updateResults(plain, changed)).toBe(changed);
    const order = readDocument(ORDER);
    const locked = { ...order, schema: { ...order.schema, isLocked: true } };
    expect(updateResults(order, locked)).toBe(locked);
});

// ============ true or false ============

const SHIPPING = '{ "total": 80, "status": "open", "isMember": true, "isFree": false, "isReady": false }';
const SHIPPING_SHAPE = buildShape({ isFree: "total >= 100 and isMember", isReady: "isFree and status == 'paid'" });

test("updates a boolean when a number, a text, or another boolean changes", () => {
    const order = readDocument(SHIPPING, SHIPPING_SHAPE);
    const free = setNumber(order, ["total"], "120");
    expect(writeJson(free)).toBe(SHIPPING.replace("80", "120").replace('"isFree": false', '"isFree": true'));
    const { id } = findValue(free.root, ["status"]);
    const paid = edit(free, (current) => replaceValue(current, id, { kind: "text", id, text: "paid" }));
    expect(writeJson(paid)).toContain('"isFree": true, "isReady": true');
    const { id: memberId } = findValue(paid.root, ["isMember"]);
    const left = edit(paid, (current) => {
        return replaceValue(current, memberId, { kind: "boolean", id: memberId, isTrue: false });
    });
    expect(writeJson(left)).toContain('"isFree": false, "isReady": false');
});

test("says when a boolean is not what its formula gives", () => {
    expect(findMessages(readDocument(SHIPPING.replace("80", "120"), SHIPPING_SHAPE))).toEqual([
        "isFree must be true, as its formula gives.",
    ]);
});

test("changes no field to another type", () => {
    const order = readDocument('{ "a": 2, "b": 0, "c": false }', buildShape({ b: "a > 1", c: "a * 2" }));
    const edited = setNumber(order, ["a"], "3");
    expect(writeJson(edited)).toBe('{ "a": 3, "b": 0, "c": false }');
    expect(findMessages(edited)).toEqual(["b: Formula must give a number.", "c: Formula must give true or false."]);
});

test("fills in a blank field with either type, unless its template tells", () => {
    const shape = buildShape({ total: "price > 2" });
    const order = readDocument('{ "price": 2, "total": null }', shape);
    expect(writeJson(setNumber(order, ["price"], "3"))).toBe('{ "price": 3, "total": true }');
    const { root: value } = readJson('{ "price": 0, "total": 0 }');
    if (value.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const dish: Template = { key: "Dish", name: "Dish", value, shape };
    const dishes = readDocument('[{ "price": 2, "total": null }]', { itemTemplateKey: "Dish" }, [dish]);
    expect(writeJson(setNumber(dishes, [0, "price"], "3"))).toBe('[{ "price": 3, "total": null }]');
});

test("clears a number and fills it in again, as its if has no else", () => {
    const shape = buildShape({ discount: "if(price > 10, 20)", half: "if(price > 10, discount / 2, 0)" });
    const order = readDocument('{ "price": 12, "discount": 20, "half": 10 }', shape);
    const cheap = setNumber(order, ["price"], "5");
    expect(writeJson(cheap)).toBe('{ "price": 5, "discount": null, "half": 0 }');
    expect(findMessages(cheap)).toEqual([]);
    expect(writeJson(setNumber(cheap, ["price"], "12"))).toBe('{ "price": 12, "discount": 20, "half": 10 }');
    expect(findMessages(readDocument('{ "price": 5, "discount": 20, "half": 0 }', shape))).toEqual([
        "discount must be blank, as its formula gives.",
    ]);
});

test("leaves a field out of a copy while its result is blank", () => {
    const { root: value } = readJson('{ "price": 0, "discount": 0 }');
    if (value.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const dish: Template = { key: "Dish", name: "Dish", value, shape: buildShape({ discount: "if(price > 10, 20)" }) };
    const dishes = readDocument('[{ "price": 1 }]', { itemTemplateKey: "Dish" }, [dish]);
    const cheap = setNumber(dishes, [0, "price"], "5");
    expect(writeJson(cheap)).toBe('[{ "price": 5 }]');
    expect(findMessages(cheap)).toEqual([]);
    const filled = setNumber(cheap, [0, "price"], "12");
    expect(writeJson(filled)).toBe('[{ "price": 12, "discount": 20 }]');
    expect(writeJson(setNumber(filled, [0, "price"], "5"))).toBe('[{ "price": 5, "discount": null }]');
});

// ============ fields inside an object ============

const PARCEL = '{ "parcel": { "width": 2, "lid": { "height": 3 } }, "area": 6, "note": "x" }';
const PARCEL_SHAPE = buildShape({ area: "parcel.width * parcel.lid.height" });

test("updates a formula when a field inside an object changes", () => {
    const wider = setNumber(readDocument(PARCEL, PARCEL_SHAPE), ["parcel", "width"], "4");
    expect(findValue(wider.root, ["area"])).toMatchObject({ text: "12" });
    const higher = setNumber(wider, ["parcel", "lid", "height"], "5");
    expect(findValue(higher.root, ["area"])).toMatchObject({ text: "20" });
    expect(findMessages(higher)).toEqual([]);
});

test("updates a formula when its object is removed, added, or replaced", () => {
    const order = readDocument(PARCEL, PARCEL_SHAPE);
    const gone = edit(order, (current) => removeEntry(current, findValue(current.root, ["parcel"]).id));
    expect(findValue(gone.root, ["area"])).toMatchObject({ text: "6" });
    expect(findMessages(gone)).toEqual(["area: 'parcel' must be a field of this object."]);
    const back = edit(gone, (current) => readEditedText(current, PARCEL.replace('"width": 2', '"width": 10')));
    expect(findValue(back.root, ["area"])).toMatchObject({ text: "30" });
    const { id } = findValue(back.root, ["parcel", "lid"]);
    const lid = { ...readJson('{ "height": 7 }').root, id };
    expect(findValue(edit(back, (current) => replaceValue(current, id, lid)).root, ["area"])).toMatchObject({
        text: "70",
    });
});

test("lists an object on the way that is blank or of another type", () => {
    const order = readDocument('{ "parcel": null, "area": 6 }', buildShape({ area: "parcel.width * 2" }));
    expect(findMessages(order)).toEqual(["area: 'parcel' must be filled in."]);
    const text = readDocument('{ "parcel": "small", "area": 6 }', buildShape({ area: "parcel.width * 2" }));
    expect(findMessages(text)).toEqual(["area: 'parcel' must be an object to have the field 'width'."]);
});

test("calculates the formulas inside an object before those around it", () => {
    const shape: Shape = {
        fields: new Map([
            ["total", { formula: "line.total + 1" }],
            ["line", buildShape({ total: "price * 2" })],
        ]),
    };
    const order = readDocument('{ "total": 7, "line": { "total": 6, "price": 3 } }', shape);
    const edited = setNumber(order, ["line", "price"], "5");
    expect(writeJson(edited)).toBe('{ "total": 11, "line": { "total": 10, "price": 5 } }');
});

test("changes no result when only other fields inside the object change, or the file is minified", () => {
    const order = readDocument(
        '{ "parcel": { "width": 2, "depth": 1 }, "area": 99 }', // another program wrote it
        buildShape({ area: "parcel.width * 2" }),
    );
    expect(findValue(setNumber(order, ["parcel", "depth"], "8").root, ["area"])).toMatchObject({ text: "99" });
    expect(findValue(edit(order, minify).root, ["area"])).toMatchObject({ text: "99" });
});

test("takes the last of a repeated key inside an object", () => {
    const order = readDocument(
        '{ "parcel": { "width": 2, "width": 5 }, "area": 10 }',
        buildShape({ area: "parcel.width * 2" }),
    );
    expect(findMessages(order)).toEqual(["width must be unique in its object."]);
});

function readCopies(): JastriDocument {
    const { root: value } = readJson('{ "width": 1, "height": 1 }');
    if (value.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const box: Template = { key: "Box", name: "Box", value, shape: buildShape({ height: "width * 2" }) };
    const shape: Shape = {
        fields: new Map([
            ["first", { templateKey: "Box" }],
            ["second", { templateKey: "Box" }],
            ["area", { formula: "first.width * second.height" }],
        ]),
    };
    const json = '{ "first": { "width": 3, "height": 6 }, "second": { "width": 2, "height": 4 }, "area": 12 }';
    return readDocument(json, shape, [box]);
}

test("uses the fields inside a copy of a template, and takes one that it lacks for blank", () => {
    const boxes = setNumber(readCopies(), ["second", "width"], "5");
    expect(findValue(boxes.root, ["area"])).toMatchObject({ text: "30" });
    const { id } = findValue(boxes.root, ["first", "width"]);
    const cleared = edit(boxes, (current) => clearField(current, id)?.document ?? current);
    expect(findMessages(cleared)).toContain("area: 'first.width' must be filled in.");
});

test("renames a field of a copy in the formulas outside it", () => {
    const boxes = readCopies();
    const one = renameField(boxes, findValue(boxes.root, ["second", "height"]).id, "depth");
    expect(findShape(one.schema.rootShape, ["area"])).toEqual({ formula: "first.width * second.depth" });
    const all = renameCopyFields(boxes, { templateKey: "Box", keys: ["width"] }, "unit-width");
    expect(findShape(all.schema.rootShape, ["area"])).toEqual({ formula: "first.{unit-width} * second.height" });
});

test("renames an object and a field inside it in the formulas, letter by letter and back", () => {
    const order = readDocument(PARCEL, PARCEL_SHAPE);
    for (const [steps, half, whole, formula] of [
        [["parcel", "width"], "wid", "unit-width", "parcel.{unit-width} * parcel.lid.height"],
        [["parcel"], "b", "box", "box.width * box.lid.height"],
        [["parcel", "lid"], "", "cover", "parcel.width * parcel.cover.height"],
    ] as const) {
        const { id } = findValue(order.root, steps);
        const start = findRenameStart(order, id);
        const typed = edit(order, (current) => renameField(current, id, half, undefined, start));
        const renamed = edit(typed, (current) => renameField(current, id, whole, undefined, start));
        expect(findShape(renamed.schema.rootShape, ["area"])).toEqual({ formula });
        expect(findMessages(renamed)).toEqual([]);
        const back = edit(renamed, (current) => renameField(current, id, steps[steps.length - 1], undefined, start));
        expect(back.schema.rootShape).toEqual(order.schema.rootShape);
    }
});

test("renames a field inside an object in the formulas when its key changes in the JSON or is replaced", () => {
    const order = readDocument(PARCEL, PARCEL_SHAPE);
    const edited = readEditedText(order, PARCEL.replace("height", "depth"));
    expect(findShape(edited.schema.rootShape, ["area"])).toEqual({ formula: "parcel.width * parcel.lid.depth" });
    const both = readEditedText(order, PARCEL.replace("parcel", "box").replace("width", "size"));
    expect(findMessages(both)).toEqual([]);
});

test("keeps a shared formula until the field inside the last item is renamed", () => {
    const shape: Shape = { items: buildShape({ area: "size.width * 2" }) };
    const list = readDocument('[{ "size": { "width": 1 }, "area": 2 }, { "size": { "width": 3 }, "area": 6 }]', shape);
    const first = renameField(list, findValue(list.root, [0, "size", "width"]).id, "depth");
    expect(findShape(first.schema.rootShape, [EVERY_ITEM, "area"])).toEqual({ formula: "size.width * 2" });
    const both = renameField(first, findValue(first.root, [1, "size", "width"]).id, "depth");
    expect(findShape(both.schema.rootShape, [EVERY_ITEM, "area"])).toEqual({ formula: "size.depth * 2" });
});

test("updates one object of a long list without a look at the others", () => {
    const items = Array.from({ length: 20_000 }, () => '{"size": {"width": 3}, "area": 6}').join(",");
    const list = readDocument(`[${items}]`, { items: buildShape({ area: "size.width * 2" }) });
    const edited = setNumber(list, [19_999, "size", "width"], "4");
    expect(findValue(edited.root, [19_999, "area"])).toMatchObject({ text: "8" });
    expect(findValue(edited.root, [0])).toBe(findValue(list.root, [0]));
});

// ============ lists in formulas ============

const LINES =
    '{ "lines": [{ "price": 1, "count": 2 }, { "price": 3, "count": 4 }], "total": 14, "scores": [1, 2], "best": 2 }';
const LINES_SHAPE = buildShape({ total: "sum(lines.price * lines.count)", best: "max(scores)" });

function findTotals(document: JastriDocument): readonly unknown[] {
    return ["total", "best"].map((key) => {
        const value = findValue(document.root, [key]);
        return value.kind === "number" ? Number(value.text) : value.kind;
    });
}

test("updates a formula when an item of its list changes", () => {
    const order = readDocument(LINES, LINES_SHAPE);
    expect(findMessages(order)).toEqual([]);
    expect(findTotals(setNumber(order, ["lines", 1, "price"], "5"))).toEqual([22, 2]);
    expect(findTotals(setNumber(order, ["scores", 0], "9"))).toEqual([14, 9]);
});

test("updates a formula when items are added, moved, cleared, or removed", () => {
    const order = readDocument(LINES, LINES_SHAPE);
    const list = findValue(order.root, ["lines"]);
    const item = copyValue(readJson('{ "price": 10, "count": 1 }').root);
    const longer = edit(order, (current) => addItem(current, list.id, 1, item));
    expect(findTotals(longer)).toEqual([24, 2]);
    const moved = edit(longer, (current) => moveEntry(current, item.id, 0));
    expect(findTotals(moved)).toEqual([24, 2]);
    const { id } = findValue(moved.root, ["lines", 0, "count"]);
    const blank = edit(moved, (current) => replaceValue(current, id, { kind: "null", id }));
    expect(findTotals(blank)).toEqual([14, 2]);
    expect(findMessages(blank)).toEqual([]);
    const shorter = edit(blank, (current) => removeEntry(current, findValue(current.root, ["lines", 2]).id));
    expect(findTotals(shorter)).toEqual([2, 2]);
});

test("gives 0 for an empty list, and lists a function that needs a value", () => {
    const order = readDocument(LINES, LINES_SHAPE);
    const empty = ["lines", "scores"].reduce((document, key) => {
        const { id } = findValue(document.root, [key]);
        return edit(document, (current) => replaceValue(current, id, { kind: "list", id, items: [] }));
    }, order);
    expect(findTotals(empty)).toEqual([0, 2]);
    expect(findMessages(empty)).toEqual(["best: 'scores' must have at least one value for max."]);
});

test("updates a formula when its blank list becomes an empty one", () => {
    const order = readDocument('{ "lines": null, "total": 14 }', buildShape({ total: "count(lines)" }));
    const { id } = findValue(order.root, ["lines"]);
    const empty = edit(order, (current) => replaceValue(current, id, { kind: "list", id, items: [] }));
    expect(findValue(empty.root, ["total"])).toMatchObject({ text: "0" });
});

test("calculates the formulas of the items before one that uses them", () => {
    const shape: Shape = {
        fields: new Map<string, Shape>([
            ["total", { formula: "sum(lines.cost)" }],
            ["lines", { items: buildShape({ cost: "price * 2" }) }],
        ]),
    };
    const order = readDocument(
        '{ "total": 6, "lines": [{ "price": 1, "cost": 2 }, { "price": 2, "cost": 4 }] }',
        shape,
    );
    const edited = setNumber(order, ["lines", 0, "price"], "5");
    expect(findValue(edited.root, ["total"])).toMatchObject({ text: "14" });
});

test("changes no result of a list when another field of an item changes, or the file is minified", () => {
    const json = '{ "lines": [{ "price": 1, "note": 1 }], "total": 99 }'; // another program wrote the 99
    const order = readDocument(json, buildShape({ total: "sum(lines.price)" }));
    expect(findValue(setNumber(order, ["lines", 0, "note"], "8").root, ["total"])).toMatchObject({ text: "99" });
    expect(findValue(edit(order, minify).root, ["total"])).toMatchObject({ text: "99" });
});

test("uses the items of a list that follow a template, and of one inside an object", () => {
    const { schema } = readDishes("[]");
    const shape: Shape = {
        fields: new Map<string, Shape>([
            ["menu", { fields: new Map([["dishes", { itemTemplateKey: "Dish" }]]) }],
            ["sum", { formula: "sum(menu.dishes.total)" }],
        ]),
    };
    const json = '{ "menu": { "dishes": [{ "price": 2, "count": 3, "total": 6 }, { "count": 1 }] }, "sum": 6 }';
    const cafe = readDocument(json, shape, [...schema.templates]);
    const edited = setNumber(cafe, ["menu", "dishes", 0, "price"], "4");
    expect(findValue(edited.root, ["sum"])).toMatchObject({ text: "12" });
});

test("takes a field that only the template has for a blank one in every item", () => {
    const { schema } = readDishes("[]");
    const shape: Shape = {
        fields: new Map<string, Shape>([
            ["dishes", { itemTemplateKey: "Dish" }],
            ["sum", { formula: "sum(dishes.price)" }],
        ]),
    };
    const cafe = readDocument('{ "dishes": [{ "count": 3 }], "sum": 0 }', shape, [...schema.templates]);
    expect(findMessages(cafe).filter((message) => message.startsWith("sum"))).toEqual([]);
});

test("renames a field of the items in the formulas once every item has the new name", () => {
    const order = readDocument(LINES, LINES_SHAPE);
    const first = edit(order, (current) =>
        renameField(current, findValue(current.root, ["lines", 0, "price"]).id, "cost"),
    );
    expect(findShape(first.schema.rootShape, ["total"])).toEqual(LINES_SHAPE.fields?.get("total"));
    const both = edit(first, (current) =>
        renameField(current, findValue(current.root, ["lines", 1, "price"]).id, "cost"),
    );
    expect(findShape(both.schema.rootShape, ["total"])).toEqual({ formula: "sum(lines.cost * lines.count)" });
    expect(findMessages(both)).toEqual([]);
});

test("renames a list and a field of its items in the formulas, also when the JSON changes", () => {
    const order = readDocument(LINES, LINES_SHAPE);
    const edited = readEditedText(order, LINES.replaceAll('"price"', '"cost"'));
    expect(findShape(edited.schema.rootShape, ["total"])).toEqual({ formula: "sum(lines.cost * lines.count)" });
    const { id } = findValue(order.root, ["lines"]);
    const renamed = edit(order, (current) => renameField(current, id, "order lines"));
    expect(findShape(renamed.schema.rootShape, ["total"])).toEqual({
        formula: "sum({order lines}.price * {order lines}.count)",
    });
});

test("adds up a list of 20,000 items after an edit", () => {
    const items = Array.from({ length: 20_000 }, () => '{"price": 2, "count": 3}').join(",");
    const shape = buildShape({ total: "sum(lines.price * lines.count)" });
    const order = readDocument(`{ "lines": [${items}], "total": 120000 }`, shape);
    const edited = setNumber(order, ["lines", 19_999, "price"], "3");
    expect(findValue(edited.root, ["total"])).toMatchObject({ text: "120003" });
});

// ============ one item of a list ============

const DRINKS = `{
  "drink": "Coffee",
  "lines": [{ "name": "Coffee", "price": 3, "count": 2 }, { "name": "Tea", "price": 4, "count": 1 }],
  "cost": 3,
  "first": 3
}`;
const DRINKS_SHAPE = buildShape({ cost: "lines[name: drink].price", first: "lines[0].price" });

test("updates a formula when its item or the field of its lookup changes", () => {
    const order = readDocument(DRINKS, DRINKS_SHAPE);
    const cheaper = setNumber(order, ["lines", 0, "price"], "2");
    expect(readTexts(cheaper, ["cost", "first"])).toEqual(["2", "2"]);
    const { id } = findValue(order.root, ["drink"]);
    const tea = edit(order, (current) => replaceValue(current, id, { kind: "text", id, text: "Tea" }));
    expect(readTexts(tea, ["cost", "first"])).toEqual(["4", "3"]);
});

test("follows an item that moves by its lookup, and not by its index", () => {
    const order = readDocument(DRINKS, DRINKS_SHAPE);
    const moved = edit(order, (current) => moveEntry(current, findValue(current.root, ["lines", 0]).id, 1));
    expect(readTexts(moved, ["cost", "first"])).toEqual(["3", "4"]);
});

test("keeps the result when the item is gone", () => {
    const order = readDocument(DRINKS, DRINKS_SHAPE);
    const removed = edit(order, (current) => removeEntry(current, findValue(current.root, ["lines", 0]).id));
    expect(readTexts(removed, ["cost", "first"])).toEqual(["3", "4"]);
    expect(findMessages(removed)).toEqual([
        "cost: 'lines[name: drink]' must match an item, and none has the 'name' \"Coffee\".",
    ]);
});

test("changes no result when another item or another field of the item changes", () => {
    const order = readDocument(DRINKS.replace('"cost": 3', '"cost": 99'), DRINKS_SHAPE); // the file holds another one
    expect(readTexts(setNumber(order, ["lines", 1, "price"], "5"), ["cost"])).toEqual(["99"]);
    expect(readTexts(setNumber(order, ["lines", 0, "count"], "5"), ["cost"])).toEqual(["99"]);
    expect(readTexts(setNumber(order, ["lines", 0, "price"], "5"), ["cost"])).toEqual(["5"]);
});

test("renames the fields of a lookup, and those of its item", () => {
    const order = readDocument(DRINKS, DRINKS_SHAPE);
    const inJson = readEditedText(order, DRINKS.replaceAll('"name"', '"title"').replaceAll('"price"', '"unit-price"'));
    expect(findShape(inJson.schema.rootShape, ["cost"])).toEqual({ formula: "lines[title: drink].{unit-price}" });
    const { id } = findValue(order.root, ["drink"]);
    const renamed = edit(order, (current) => renameField(current, id, "my drink"));
    expect(findShape(renamed.schema.rootShape, ["cost"])).toEqual({ formula: "lines[name: {my drink}].price" });
    const ofItem = edit(order, (current) =>
        renameField(current, findValue(current.root, ["lines", 0, "price"]).id, "fee"),
    );
    expect(findShape(ofItem.schema.rootShape, ["first"])).toEqual({ formula: "lines[0].fee" });
    expect(findMessages(ofItem)).toEqual([]);
});

test("finds the fields of one item", () => {
    const { root, schema } = readDocument(DRINKS, DRINKS_SHAPE);
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields } = findFormulaDetails(root, buildSettings(schema), "cost");
    const lookup = (text: string): FormulaField | undefined => {
        const [reference] = findFieldReferences(readTokens(text), "cost");
        return findFormulaField(fields, reference.path);
    };
    expect(lookup("lines[1]")).toMatchObject({ key: "[1]", kind: "object", text: "{3}" });
    expect(lookup("lines[name: drink].price")).toMatchObject({ key: "price", text: "3" });
    expect(lookup('lines[name: "Tea"].price')).toMatchObject({ key: "price", text: "4" });
    expect(lookup("lines[2]")).toBeUndefined();
    expect(lookup('lines[name: "Cocoa"].price')).toBeUndefined();
});

// ============ lists and templates ============

test("uses the fields of the same item in a list of one type", () => {
    const shape: Shape = { fields: new Map([["lines", { items: buildShape({ total: "price * count" }) }]]) };
    const lines = '{ "lines": [{ "price": 1, "count": 2, "total": 2 }, { "price": 3, "count": 1, "total": 3 }] }';
    const edited = setNumber(readDocument(lines, shape), ["lines", 1, "count"], "5");
    expect(writeJson(edited)).toBe(
        '{ "lines": [{ "price": 1, "count": 2, "total": 2 }, { "price": 3, "count": 5, "total": 15 }] }',
    );
    const { id } = findValue(edited.root, ["lines", 0, "total"]);
    const changed = edit(edited, (current) => changeSettings(current, id, { formula: "price + count" }));
    expect(writeJson(changed)).toBe(
        '{ "lines": [{ "price": 1, "count": 2, "total": 3 }, { "price": 3, "count": 5, "total": 8 }] }',
    );
});

test("calculates a new item", () => {
    const shape: Shape = { items: buildShape({ total: "price * 2 + 1" }) };
    const list = readDocument('[{ "price": 1, "total": 3 }]', shape);
    const item = copyValue(readJson('{ "price": 0, "total": 0 }').root);
    expect(writeJson(edit(list, (current) => addItem(current, current.root.id, 0, item)))).toBe(
        '[{ "price": 0, "total": 1 }, { "price": 1, "total": 3 }]',
    );
});

test("adds the result to a copy that lacks the field, at its place", () => {
    const dishes = readDishes('[{ "price": 2, "count": 3, "note": "x" }]');
    expect(findMessages(dishes)).toEqual(["total must be 6, as its formula gives."]);
    expect(writeJson(setNumber(dishes, [0, "price"], "4"))).toContain('"total": 12');
});

test("takes a field that was cleared out of a copy for a blank one", () => {
    const dishes = readDishes('[{ "price": 2, "count": 3, "total": 6 }]');
    const { id } = findValue(dishes.root, [0, "price"]);
    const cleared = edit(dishes, (current) => clearField(current, id)?.document ?? current);
    expect(writeJson(cleared)).toContain('"total": 6');
    expect(findMessages(cleared)).toEqual(["total: 'price' must be filled in."]);
});

test("updates the default values of a template on its page", () => {
    const dishes = readDishes('[{ "price": 2, "count": 3, "total": 6 }]');
    const { id } = findValue(dishes.schema.templates[0].value, ["price"]);
    const edited = edit(dishes, (current) => {
        return editTemplatePage(current, "Dish", (page) => replaceValue(page, id, { kind: "number", id, text: "7" }));
    });
    expect(findValue(edited.schema.templates[0].value, ["total"])).toMatchObject({ text: "7" });
    expect(edited.root).toBe(dishes.root);
});

test("does not offer a field with a formula to be filled in every copy", () => {
    const { templates } = readDishes("[]").schema;
    expect(findFillableFields(templates[0], templates).map(({ keys }) => keys)).toEqual([["price"], ["count"]]);
});

test("updates one item of a long list without a look at the others", () => {
    const items = Array.from({ length: 20_000 }, () => '{"price": 2, "count": 3, "total": 6}').join(",");
    const dishes = readDishes(`[${items}]`);
    const edited = setNumber(dishes, [19_999, "price"], "3");
    expect(findValue(edited.root, [19_999, "total"])).toMatchObject({ text: "9" });
    expect(findValue(edited.root, [0])).toBe(findValue(dishes.root, [0]));
    expect(findMessages(edited)).toEqual([]);
});

test("calculates a chain of 1000 formulas that each use the one before twice", () => {
    const keys = Array.from({ length: 1000 }, (_, index) => `f${index}`);
    const formulas = Object.fromEntries(keys.slice(1).map((key, index) => [key, `(f${index} + f${index}) / 2`]));
    const json = `{${keys.map((key) => `"${key}": 0`).join(", ")}}`;
    const edited = setNumber(readDocument(json, buildShape(formulas)), ["f0"], "5");
    expect(findValue(edited.root, ["f999"])).toMatchObject({ text: "5" });
});

// ============ problems ============

test("lists a result that does not fit its formula, with the number that does", () => {
    const order = readDocument('{ "price": 2, "quantity": 3, "total": 5, "tax": 0.5 }');
    expect(findMessages(order)).toEqual(["total must be 6, as its formula gives."]); // tax fits the 5 in the file
});

test("lists formulas that use each other, and keeps their results", () => {
    const circle = readDocument('{ "a": 1, "b": 2, "c": 3 }', buildShape({ a: "b + c", b: "a" }));
    expect(writeJson(setNumber(circle, ["c"], "9"))).toBe('{ "a": 1, "b": 2, "c": 9 }');
    expect(findMessages(circle)).toEqual([
        "a: 'b' must not be used, as it depends on 'a'.",
        "b: 'a' must not be used, as it depends on 'b'.",
    ]);
});

test("lists a formula once, with the number of its other mistakes", () => {
    const order = readDocument('{ "total": 1 }', buildShape({ total: "size + size + width * depth" }));
    expect(findMessages(order)).toEqual(["total: 'size' must be a field of this object. And 2 more."]);
});

test("keeps a formula that cannot be read, and lists it", () => {
    const order = readDocument('{ "total": 1 }', buildShape({ total: "add(lines.total)" }));
    expect(findMessages(order)).toEqual(["total: 'add' must be a function to be before '(', such as sqrt."]);
});

test("says nothing about the formula of a field that is gone", () => {
    expect(findMessages(readDocument('{ "price": 1 }'))).toEqual([]);
});

// ============ renames ============

test("renames a field in the formulas that use it, letter by letter and back", () => {
    const order = readDocument(ORDER);
    const { id } = findValue(order.root, ["price"]);
    const start = findRenameStart(order, id);
    const half = edit(order, (current) => renameField(current, id, "unit-pr", undefined, start));
    const whole = edit(half, (current) => renameField(current, id, "unit-price", undefined, start));
    expect(findShape(whole.schema.rootShape, ["total"])).toEqual({ formula: "{unit-price} * quantity" });
    expect(writeJson(whole)).toBe(ORDER.replace("price", "unit-price"));
    const back = edit(whole, (current) => renameField(current, id, "price", undefined, start));
    expect(back.schema.rootShape).toEqual(order.schema.rootShape);
});

test("moves a formula with its own field", () => {
    const order = readDocument(ORDER);
    const { id } = findValue(order.root, ["total"]);
    const renamed = edit(order, (current) => renameField(current, id, "net"));
    expect(renamed.schema.rootShape).toEqual(buildShape({ tax: "net * 0.1", net: "price * quantity" }));
});

test("keeps the formula that items share until the last one is renamed", () => {
    const shape: Shape = { items: buildShape({ total: "price * 2" }) };
    const list = readDocument('[{ "price": 1, "total": 2 }, { "price": 3, "total": 6 }]', shape);
    const first = renameField(list, findValue(list.root, [0, "price"]).id, "cost");
    expect(findShape(first.schema.rootShape, [EVERY_ITEM, "total"])).toEqual({ formula: "price * 2" });
    expect(findMessages(first)).toEqual(["total: 'price' must be a field of this object."]);
    const both = renameField(first, findValue(first.root, [1, "price"]).id, "cost");
    expect(findShape(both.schema.rootShape, [EVERY_ITEM, "total"])).toEqual({ formula: "cost * 2" });
});

test("renames a field in the formulas when its key changes in the JSON", () => {
    const order = readDocument(ORDER);
    const edited = readEditedText(order, ORDER.replace("quantity", "count"));
    expect(findShape(edited.schema.rootShape, ["total"])).toEqual({ formula: "price * count" });
});

test("renames a field in the formulas of a template and in its copies", () => {
    const dishes = readDishes('[{ "price": 2, "count": 3, "total": 6 }]');
    const { id } = findValue(dishes.schema.templates[0].value, ["price"]);
    const page = edit(dishes, (current) =>
        editTemplatePage(current, "Dish", (shown) => renameField(shown, id, "cost")),
    );
    expect(page.schema.templates[0].shape.fields?.get("total")).toEqual({ formula: "cost * count" });
    const field = { templateKey: "Dish", keys: ["price"] };
    const renamed = edit(page, (current) => renameCopyFields(current, field, "cost"));
    expect(findMessages(renamed)).toEqual([]);
    expect(findCopyFields(renamed, { templateKey: "Dish", keys: ["cost"] })).toHaveLength(1);
});

test("drops the formula when the field gets another type", () => {
    const order = readDocument(ORDER);
    const { id } = findValue(order.root, ["total"]);
    const list: JsonValue = { kind: "list", id, items: [{ value: { kind: "number", id: -1, text: "1" } }] };
    expect(resolveShape(retypeValue(order, id, list), id).items).toBeUndefined();
    expect(removeEntry(order, id).schema.rootShape.fields?.has("total")).toBe(false);
});

// ============ details ============

test("finds the fields that a formula can name, and those that lead back to it", () => {
    const { root, schema } = readDocument(
        '{ "name": "Ada", "price": 12.50, "isPaid": false, "count": null, "lines": [], "total": 1, "tax": 2 }',
    );
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields, result } = findFormulaDetails(root, buildSettings(schema), "total");
    expect(fields).toMatchObject([
        { key: "name", kind: "text", text: "Ada", isCircular: false },
        { key: "price", kind: "number", text: "12.50", isCircular: false },
        { key: "isPaid", kind: "boolean", text: "false", isCircular: false },
        { key: "count", kind: "blank", text: "", isCircular: false },
        { key: "lines", kind: "list", text: "[0]", isCircular: false },
        { key: "total", kind: "number", text: "1", isCircular: true },
        { key: "tax", kind: "number", text: "2", isCircular: true },
    ]);
    expect(result).toMatchObject({
        kind: "mistakes",
        mistakes: [{ message: "'quantity' must be a field of this object." }],
    });
    expect(findFormulaDetails(root, buildSettings(schema), "price").result).toBeUndefined();
});

test("finds the fields inside an object, and those that only its template has", () => {
    const { root, schema } = readDocument(
        '{ "box": { "width": 2, "lid": { "height": 3 }, "tags": [] }, "total": 1 }',
        {
            fields: new Map<string, Shape>([
                ["box", { templateKey: "Box" }],
                ["total", { formula: "box.width" }],
            ]),
        },
        readCopies().schema.templates.slice(),
    );
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields } = findFormulaDetails(root, buildSettings(schema), "total");
    expect(findFormulaField(fields, ["box"])).toMatchObject({ kind: "object", text: "{3}" });
    expect(
        findFormulaField(fields, ["box"])
            ?.findFields?.()
            .map(({ key, kind }) => [key, kind]),
    ).toEqual([
        ["width", "number"],
        ["lid", "object"],
        ["tags", "list"],
        ["height", "blank"],
    ]);
    expect(findFormulaField(fields, ["box", "lid", "height"])).toMatchObject({ kind: "number", text: "3" });
    expect(findFormulaField(fields, ["box", "width", "height"])).toBeUndefined();
});

test("finds the fields of the items in a list, with their first values", () => {
    const { root, schema } = readDocument(
        `{ "lines": [
            { "name": "Tea", "price": 1, "size": { "width": 1 } }, { "price": null, "tags": [] }, { "price": 2 },
            { "price": 3, "size": { "width": 4 } }, { "price": 4 }, 5
        ], "scores": [1], "total": 1 }`,
        EMPTY_SHAPE,
    );
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields } = findFormulaDetails(root, buildSettings(schema), "total");
    expect(findFormulaField(fields, ["lines"])).toMatchObject({ kind: "list", text: "[6]" });
    expect(findFormulaField(fields, ["lines"])?.findFields?.()).toMatchObject([
        { key: "name", kind: "text", text: '"Tea"', isOfItems: true },
        { key: "price", kind: "number", text: "1, 2, 3, ..." },
        { key: "size", kind: "object", text: "{1}, {1}" },
    ]);
    expect(findFormulaField(fields, ["lines", "size", "width"])).toMatchObject({ kind: "number", text: "1, 4" });
    expect(findFormulaField(fields, ["scores"])?.findFields).toBeUndefined();
});

test("finds the fields of the template in an empty list", () => {
    const { schema } = readDishes("[]");
    const shape: Shape = { fields: new Map([["dishes", { itemTemplateKey: "Dish" }]]) };
    const { root, schema: cafe } = readDocument('{ "dishes": [], "sum": 0 }', shape, [...schema.templates]);
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields } = findFormulaDetails(root, buildSettings(cafe), "sum");
    const dishFields = findFormulaField(fields, ["dishes"])?.findFields?.() ?? [];
    expect(dishFields.map(({ key, kind }) => [key, kind])).toEqual([
        ["price", "blank"],
        ["count", "blank"],
        ["total", "blank"],
    ]);
});

test("calculates a formula that uses its own field once, from the numbers in the file", () => {
    const calculateOnce = (formula: string): FormulaDetails["resultOnce"] => {
        const { root, schema } = readDocument('{ "price": 3, "total": 4 }', buildShape({ total: formula }));
        if (root.kind !== "object") {
            throw new Error("The root must be an object.");
        }
        return findFormulaDetails(root, buildSettings(schema), "total").resultOnce;
    };
    expect(calculateOnce("total * 2 + price")).toEqual({ kind: "number", number: 11 });
    expect(calculateOnce("self * 2 + price")).toEqual({ kind: "number", number: 11 });
    expect(calculateOnce("total + pric")).toMatchObject({ kind: "mistakes", mistakes: [{}] });
    expect(calculateOnce("price * 2")).toBeUndefined();
});

test("turns a boolean over once", () => {
    const { root, schema } = readDocument('{ "isOpen": true }', buildShape({ isOpen: "not self" }));
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { resultOnce } = findFormulaDetails(root, buildSettings(schema), "isOpen");
    expect(resultOnce).toEqual({ kind: "boolean", isTrue: false });
});

test("gives the options of a field", () => {
    const shape: Shape = { fields: new Map([["status", { textType: "choice", options: ["open", "paid"] }]]) };
    const { root, schema } = readDocument('{ "status": "open", "isPaid": false }', shape);
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const { fields } = findFormulaDetails(root, buildSettings(schema), "isPaid");
    expect(fields.map(({ options }) => options)).toEqual([["open", "paid"], undefined]);
    const outer = readDocument('{ "order": { "status": "open" } }', { fields: new Map([["order", shape]]) });
    if (outer.root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    const details = findFormulaDetails(outer.root, buildSettings(outer.schema), "total");
    expect(findFormulaField(details.fields, ["order", "status"])?.options).toEqual(["open", "paid"]);
});

test("offers a field that only the template has", () => {
    const { root, schema } = readDishes('{ "price": 3 }');
    const [dish] = schema.templates;
    if (root.kind !== "object" || dish.value.kind !== "object") {
        throw new Error("The root and the template must be objects.");
    }
    const { fields } = findFormulaDetails(
        root,
        { shape: dish.shape, templateObject: dish.value, templates: schema.templates },
        "total",
    );
    expect(fields.map(({ key, kind }) => [key, kind])).toEqual([
        ["price", "number"],
        ["count", "blank"],
        ["total", "blank"],
    ]);
});
