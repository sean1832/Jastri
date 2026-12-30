import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { resolveShape } from "./edits";
import { readJson } from "./json";
import type { Template } from "./template";
import { attachMatches, findTemplateMatches } from "./template-search";
import type { JsonValue } from "./value";

const [dishValue] = [readJson('{ "name": "", "price": 0 }').root];

/** File with the template "Dish", which has a name and a price. Nothing follows it. */
function readWithDish(json: string): { document: JastriDocument; dish: Template } {
    if (dishValue.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    const dish: Template = { key: "Dish", name: "Dish", value: dishValue, shape: {} };
    const document = buildDocument(readJson(json));
    return { document: { ...document, schema: { ...document.schema, templates: [dish] } }, dish };
}

function findAt(value: JsonValue, ...steps: readonly (string | number)[]): JsonValue {
    let found: JsonValue | undefined = value;
    for (const step of steps) {
        if (typeof step === "number") {
            found = found?.kind === "list" ? found.items.at(step)?.value : undefined;
            continue;
        }
        found = found?.kind === "object" ? found.fields.find(({ key }) => key === step)?.value : undefined;
    }
    if (found === undefined) {
        throw new Error("The file must have the place.");
    }
    return found;
}

function attachAll(document: JastriDocument, dish: Template): JastriDocument {
    const ids = new Set(findTemplateMatches(document, dish).map(({ id }) => id));
    return attach(document, dish, ids);
}

function attach(document: JastriDocument, dish: Template, matchIds: ReadonlySet<number>): JastriDocument {
    const steps = attachMatches(document, dish, matchIds);
    let step = steps.next();
    while (step.done !== true) {
        step = steps.next();
    }
    return step.value;
}

test("finds objects anywhere, and says what they lack", () => {
    const { document, dish } = readWithDish(`{
        "special": { "price": 5, "name": "Pie" },
        "other": { "deep": { "name": "Tea" } },
        "note": { "name": "x", "price": 1, "extra": true },
        "empty": {}
    }`);
    const { root } = document;
    expect(findTemplateMatches(document, dish)).toMatchObject([
        { id: findAt(root, "special").id, count: 1, isWholeList: false, missingNames: [] },
        { id: findAt(root, "other", "deep").id, count: 1, isWholeList: false, missingNames: ["price"] },
    ]);

    const attached = attachAll(document, dish);
    expect(attached.root).toBe(root);
    expect(resolveShape(attached, findAt(root, "note").id).templateKey).toBeUndefined();
    expect(findTemplateMatches(attached, dish)).toEqual([]);
});

test("takes a list as one match when all its items fit", () => {
    const { document, dish } = readWithDish('{ "dishes": [{ "name": "Pie", "price": 1 }, null, { "name": "Tea" }] }');
    const list = findAt(document.root, "dishes");
    expect(findTemplateMatches(document, dish)).toMatchObject([
        { id: list.id, count: 2, isWholeList: true, missingNames: ["price"] },
    ]);
    const attached = attachAll(document, dish);
    expect(resolveShape(attached, list.id).itemTemplateKey).toBe("Dish");
    expect(findTemplateMatches(attached, dish)).toEqual([]);
});

test("takes the fitting items of any other list one by one", () => {
    const { document, dish } = readWithDish(
        '{ "typed": [{ "name": "Pie" }, { "size": 1 }], "mixed": ["a", { "name": "Tea" }, { "price": 2 }] }',
    );
    const { root } = document;
    const matches = findTemplateMatches(document, dish);
    expect(matches.map(({ id }) => id)).toEqual([
        findAt(root, "typed", 0).id,
        findAt(root, "mixed", 1).id,
        findAt(root, "mixed", 2).id,
    ]);
    const attached = attach(document, dish, new Set([matches[0].id, matches[1].id]));
    expect(resolveShape(attached, findAt(root, "typed").id).itemKind).toBe("mixed");
    expect([...attached.schema.itemShapes.keys()]).toEqual([matches[0].id, matches[1].id]);
    expect(findTemplateMatches(attached, dish).map(({ id }) => id)).toEqual([matches[2].id]);
});

test("takes a field that the items of a list share as one match, unless one does not fit", () => {
    const { document, dish } = readWithDish(`{
        "days": [{ "lunch": { "name": "Pie" }, "dinner": { "name": "Tea" } }, { "lunch": { "price": 1 }, "dinner": { "x": 1 } }]
    }`);
    expect(findTemplateMatches(document, dish)).toMatchObject([
        { id: findAt(document.root, "days", 0, "lunch").id, count: 2, isWholeList: false },
    ]);
    const attached = attachAll(document, dish);
    expect(findTemplateMatches(attached, dish)).toEqual([]);
});

test("attaches a field and an item of the same list, which becomes mixed", () => {
    const { document, dish } = readWithDish('{ "days": [{ "lunch": { "name": "Pie" } }, { "name": "Tea" }] }');
    const { root } = document;
    const { rootShape, itemShapes } = attachAll(document, dish).schema;
    expect(rootShape.fields?.get("days")?.itemKind).toBe("mixed");
    expect(itemShapes.get(findAt(root, "days", 1).id)).toEqual({ templateKey: "Dish" });
    expect(itemShapes.get(findAt(root, "days", 0).id)?.fields).toEqual(new Map([["lunch", { templateKey: "Dish" }]]));
});

test("turns a mixed list into one of the template once every item follows it", () => {
    const { document, dish } = readWithDish('[{ "name": "Pie" }, { "x": 1 }, { "name": "Tea" }]');
    const partly = attachAll(document, dish);
    expect(partly.schema.rootShape.itemKind).toBe("mixed");

    const { root } = document;
    const items = root.kind === "list" ? root.items.filter((_item, index) => index !== 1) : [];
    const fitting = { ...partly, root: { ...root, items } as JsonValue }; // as after removing the second item
    const loose = { ...fitting, schema: { ...fitting.schema, itemShapes: new Map() } };
    expect(attachAll(loose, dish).schema.rootShape.itemTemplateKey).toBe("Dish");
});

test("counts the attached values after each step", () => {
    const { document, dish } = readWithDish(
        '{ "a": { "name": "Pie" }, "b": [{ "name": "Tea" }, { "name": "Bun" }], "c": ["x", { "name": "Jam" }] }',
    );
    const ids = new Set(findTemplateMatches(document, dish).map(({ id }) => id));
    expect([...attachMatches(document, dish, ids)]).toEqual([1, 3, 4]);
    expect([...attachMatches(document, dish, new Set())]).toEqual([]);
});
