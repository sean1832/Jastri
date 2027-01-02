import { expect, test } from "vitest";
import { findFieldAt } from "../formula/completion";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readJson, writeJson } from "./json";
import { findNamedField, renameNamedField } from "./named-field";
import { findProblems } from "./problems";
import { updateResults } from "./results";
import { EVERY_ITEM, findShape } from "./shape";
import type { Shape } from "./shape";
import type { Template } from "./template";
import { buildTemplatePage, editTemplatePage } from "./template-page";
import type { Entry, JsonValue } from "./value";

const PARCEL = '{ "size": { "width": 2, "height": 3 }, "area": 6 }';
const ORDER =
    '{ "drink": "Tea", "lines": [{ "name": "Tea", "price": 3, "sum": 6 }, { "name": "Cola", "price": 4, "sum": 8 }], "cost": 3 }';
const DISHES = '{ "lunch": [{ "price": 2, "total": 4 }], "dinner": [{ "price": 3, "total": 6 }], "best": 3 }';

test("renames a field beside the formula, with its settings and every formula that uses it", () => {
    const shape = buildShape({ total: "price * 2", tax: "price * 0.1" }, { price: { minimum: "0" } });
    const order = readDocument('{ "price": 5, // dollars\n "total": 10, "tax": 0.5 }', shape);
    const renamed = rename(order, ["total"], "|price * 2", "unit-price");
    expect(writeJson(renamed)).toBe('{ "unit-price": 5, // dollars\n "total": 10, "tax": 0.5 }');
    expect(readFormula(renamed, ["total"])).toBe("{unit-price} * 2");
    expect(readFormula(renamed, ["tax"])).toBe("{unit-price} * 0.1");
    expect(findShape(renamed.schema.rootShape, ["unit-price"])).toEqual({ minimum: "0" });
    expect(findShape(renamed.schema.rootShape, ["price"])).toBeUndefined();
});

test("renames the name at the cursor of a path, be it the object or the field inside it", () => {
    const parcel = readDocument(PARCEL, buildShape({ area: "size.width * size.height" }));
    const inner = rename(parcel, ["area"], "size.|width * size.height", "length");
    expect(readFormula(inner, ["area"])).toBe("size.length * size.height");
    const outer = rename(parcel, ["area"], "si|ze.width * size.height", "box");
    expect(readFormula(outer, ["area"])).toBe("box.width * box.height");
    expect(writeJson(outer)).toBe(PARCEL.replace("size", "box"));
});

test("renames the field with the formula through self", () => {
    const order = readDocument('{ "price": 5, "total": 10 }', buildShape({ total: "price * 2" }));
    expect(writeJson(rename(order, ["total"], "|self + 1", "sum"))).toBe('{ "price": 5, "sum": 10 }');
});

test.each([
    ["an aggregate", "min(lines.|price)", "min(lines.cost)"],
    ["a lookup", "lines[name: drink].|price", "lines[name: drink].cost"],
    ["an index", "lines[0].|price", "lines[0].cost"],
])("renames a field in every item of a list from %s", (_place, marked, expected) => {
    const order = readOrder(marked.replace("|", ""));
    const field = findField(order, ["cost"], marked);
    expect(field?.valueIds.size).toBe(2);
    const renamed = rename(order, ["cost"], marked, "cost");
    expect(writeJson(renamed)).toBe(ORDER.replaceAll('"price"', '"cost"'));
    expect(readFormula(renamed, ["cost"])).toBe(expected);
    expect(readFormula(renamed, ["lines", EVERY_ITEM, "sum"])).toBe("cost * 2");
});

test("renames the key and the value of a lookup", () => {
    const order = readOrder("lines[name: drink].price");
    const key = rename(order, ["cost"], "lines[na|me: drink].price", "title");
    expect(readFormula(key, ["cost"])).toBe("lines[title: drink].price");
    expect(writeJson(key)).toBe(ORDER.replaceAll('"name"', '"title"'));
    const value = rename(order, ["cost"], "lines[name: dr|ink].price", "pick");
    expect(readFormula(value, ["cost"])).toBe("lines[name: pick].price");
});

test("renames a field in every item from the formula that the items share", () => {
    const order = readOrder("min(lines.price)");
    const renamed = rename(order, ["lines", 1, "sum"], "|price * 2", "cost");
    expect(writeJson(renamed)).toBe(ORDER.replaceAll('"price"', '"cost"'));
    expect(readFormula(renamed, ["lines", EVERY_ITEM, "sum"])).toBe("cost * 2");
    expect(readFormula(renamed, ["cost"])).toBe("min(lines.cost)");
});

test("renames a field in every copy of a template, and in the template", () => {
    const menu = readDishes();
    const renamed = rename(menu, ["best"], "max(dinner.|price)", "cost");
    expect(writeJson(renamed)).toBe(DISHES.replaceAll('"price"', '"cost"'));
    const [dish] = renamed.schema.templates;
    expect(dish.value.kind === "object" && dish.value.fields.map(({ key }) => key)).toEqual(["cost", "total", "note"]);
    expect(findShape(dish.shape, ["total"])).toEqual({ formula: "cost * 2" });
    expect(readFormula(renamed, ["best"])).toBe("max(dinner.cost)");
    expect(findProblems(renamed)).toEqual([]);
});

test("renames only the field of a template on its page", () => {
    const menu = readDishes();
    const [dish] = menu.schema.templates;
    const renamed = editTemplatePage(menu, "Dish", (page) => {
        const { id } = findValue(page.root, ["total"]);
        const field = findNamedField(page, id, ["price"]);
        return field === undefined ? page : renameNamedField(page, field, "cost", true);
    });
    expect(buildTemplatePage(menu, dish).root).toBe(dish.value);
    expect(findShape(renamed.schema.templates[0].shape, ["total"])).toEqual({ formula: "cost * 2" });
    expect(writeJson(renamed)).toBe(DISHES);
});

test("renames a field in a single item of a mixed list", () => {
    const json = '[{ "price": 2, "total": 4 }, { "price": 3 }, "x"]';
    const list = readDocument(json, { itemKind: "mixed", items: buildShape({ total: "price * 2" }) });
    const renamed = rename(list, [0, "total"], "|price * 2", "cost");
    expect(writeJson(renamed)).toBe(json.replace("price", "cost"));
    expect(findProblems(renamed)).toEqual([]);
});

test("names the keys that are taken in any object that holds the field", () => {
    const list = '{ "lines": [{ "price": 1 }, { "price": 2, "count": 3 }], "total": 3 }';
    const order = readDocument(list, buildShape({ total: "sum(lines.price)" }));
    expect([...(findField(order, ["total"], "sum(lines.|price)")?.takenKeys ?? [])]).toEqual(["count"]);
    const inCopy = findField(readDishes(), ["best"], "max(dinner.|price)");
    expect(inCopy?.takenKeys).toEqual(new Set(["total", "note"])); // the copies lack the note
});

test.each(["lines[|0].price", "missing| + 1", "lines.missing|", "1|2", "su|m(lines.price)", "'te|xt'"])(
    "finds no field in %s",
    (marked) => {
        expect(findField(readOrder("1"), ["cost"], marked)).toBeUndefined();
    },
);

test("leaves every other part of the data as it is", () => {
    const order = readDocument(
        '{ "price": 5, "total": 10, "notes": [{ "text": "a" }] }',
        buildShape({ total: "price * 2" }),
    );
    const renamed = rename(order, ["total"], "|price * 2", "cost");
    expect(findValue(renamed.root, ["notes"])).toBe(findValue(order.root, ["notes"]));
});

test("renames a field of a long list in one pass", () => {
    const items = Array.from({ length: 20_000 }, () => '{"price": 3, "total": 6}').join(",");
    const shape: Shape = { fields: new Map([["lines", { items: buildShape({ total: "price * 2" }) }]]) };
    const order = readDocument(`{"lines": [${items}]}`, shape);
    const renamed = rename(order, ["lines", 19_999, "total"], "|price * 2", "cost");
    expect(readFormula(renamed, ["lines", EVERY_ITEM, "total"])).toBe("cost * 2");
    expect(findValue(renamed.root, ["lines", 0, "cost"])).toMatchObject({ text: "3" });
});

function buildShape(formulas: Readonly<Record<string, string>>, others: Readonly<Record<string, Shape>> = {}): Shape {
    const shapes = Object.entries(formulas).map(([key, formula]): [string, Shape] => [key, { formula }]);
    return { fields: new Map([...shapes, ...Object.entries(others)]) };
}

function readDocument(json: string, rootShape: Shape, templates: Template[] = []): JastriDocument {
    const document = buildDocument(readJson(json));
    return { ...document, schema: { ...document.schema, rootShape, templates } };
}

function readOrder(formula: string): JastriDocument {
    return readDocument(ORDER, buildShape({ cost: formula }, { lines: { items: buildShape({ sum: "price * 2" }) } }));
}

function readDishes(): JastriDocument {
    const { root: value } = readJson('{ "price": 0, "total": 0, "note": "" }');
    if (value.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const dish: Template = { key: "Dish", name: "Dish", value, shape: buildShape({ total: "price * 2" }) };
    const list: Shape = { itemTemplateKey: "Dish" };
    return readDocument(DISHES, buildShape({ best: "max(dinner.price)" }, { lunch: list, dinner: list }), [dish]);
}

// the cursor is at the line in the formula
function findField(document: JastriDocument, steps: readonly (string | number)[], marked: string) {
    const place = findFieldAt(marked.replace("|", ""), marked.indexOf("|"), String(steps.at(-1)));
    return place && findNamedField(document, findValue(document.root, steps).id, place.path);
}

function rename(
    document: JastriDocument,
    steps: readonly (string | number)[],
    marked: string,
    newKey: string,
): JastriDocument {
    const field = findField(document, steps, marked);
    if (field === undefined) {
        throw new Error(`The formula must name a field at the cursor: ${marked}.`);
    }
    return updateResults(document, renameNamedField(document, field, newKey, false));
}

function readFormula(document: JastriDocument, place: readonly (string | typeof EVERY_ITEM)[]): string | undefined {
    return findShape(document.schema.rootShape, place)?.formula;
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
