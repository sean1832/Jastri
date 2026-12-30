import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import {
    addField,
    addItem,
    changeFieldSettings,
    changeItemSettings,
    changeSettings,
    copyShape,
    findSharingValues,
    removeEntry,
    renameField,
    replaceValue,
    resolveShape,
    retypeItems,
    retypeValue,
} from "./edits";
import { readJson, writeJson } from "./json";
import { readSchema, writeSchema } from "./schema";
import { EVERY_ITEM, findShape } from "./shape";
import { makeMixedList } from "./shape-home";
import {
    addTemplate,
    attachToTemplate,
    deleteTemplate,
    detachFromTemplate,
    linkCopy,
    makeTemplate,
    renameTemplate,
} from "./template-edits";
import type { Template } from "./template";
import { buildId, copyValue } from "./value";
import type { JsonValue } from "./value";

const DISHES = '{\n  "dishes": [\n    {"name": "Pie", "price": 9.5},\n    {"name": "Tea"}\n  ]\n}\n';
const TWO_MENUS = '{ "lunch": [{ "tags": ["1"] }], "dinner": [{ "tags": ["2", "3"] }, {}] }';

test("makes a template from an item, has the list follow it, and leaves the data alone", () => {
    const menu = readDocument(DISHES);
    const dishes = findValue(menu.root, "dishes");
    const edited = makeTemplate(menu, findItem(dishes, 0).id, "Dish");

    expect(edited.root).toBe(menu.root);
    expect(edited.schema.rootShape.fields?.get("dishes")).toMatchObject({ itemTemplateKey: "Dish" });
    const [template] = edited.schema.templates;
    expect(template).toMatchObject({ key: "Dish", name: "Dish" });
    expect(writeJson(addItem(edited, dishes.id, 2, copyValue(template.value)))).toBe(
        DISHES.replace('"Tea"}', '"Tea"},\n    {"name": "", "price": 0}'),
    );
});

test("adds an empty template, leaves the data alone, and keeps it in the sidecar", () => {
    const menu = readDocument(DISHES);
    const added = addTemplate(addTemplate(menu, "Dish"), "Drink");
    expect(added.root).toBe(menu.root);
    expect(added.schema.rootShape).toBe(menu.schema.rootShape);

    const saved = readSchema(writeSchema({ ...added.schema, items: [] }));
    for (const { templates } of [added.schema, saved]) {
        expect(templates.map(({ key, name }) => [key, name])).toEqual([
            ["Dish", "Dish"],
            ["Drink", "Drink"],
        ]);
        expect(templates[0].value).toMatchObject({ kind: "object", fields: [] });
    }
});

test("adds a template under a new key when a renamed one has the key already", () => {
    const renamed = renameTemplate(addTemplate(readDocument(DISHES), "Dish"), "Dish", "Meal");
    const [, template] = addTemplate(renamed, "Dish").schema.templates;
    expect(template).toMatchObject({ key: "Dish_2", name: "Dish" });
});

test("renames a template and keeps its key, so the list still follows it", () => {
    const menu = readDocument(DISHES);
    const edited = makeTemplate(menu, findItem(findValue(menu.root, "dishes"), 0).id, "Dish");
    const renamed = renameTemplate(edited, "Dish", "Meal");
    expect(renamed.schema.templates[0]).toMatchObject({ key: "Dish", name: "Meal" });
    expect(renamed.schema.rootShape).toBe(edited.schema.rootShape);
    expect(renameTemplate(renamed, "Dish", "Meal")).toBe(renamed);
    expect(renameTemplate(renamed, "Gone", "x")).toBe(renamed);
});

test("deletes a template and leaves its settings with all that followed it", () => {
    const menu = readDocument('{ "dishes": [{ "price": 1 }], "special": { "price": 2 }, "mix": [{ "price": 3 }, 7] }');
    const pie = findItem(findValue(menu.root, "dishes"), 0);
    const limited = changeSettings(makeTemplate(menu, pie.id, "Dish"), findValue(pie, "price").id, { maximum: "50" });
    const [template] = limited.schema.templates;
    const special = findValue(menu.root, "special");
    const mixed = findItem(findValue(menu.root, "mix"), 0);
    const linked = linkCopy(linkCopy(limited, special.id, template), mixed.id, template);

    const deleted = deleteTemplate(linked, "Dish");
    expect(deleted.root).toBe(menu.root);
    expect(deleted.schema.templates).toEqual([]);
    for (const holder of [pie, special, mixed]) {
        expect(resolveShape(deleted, findValue(holder, "price").id)).toEqual({ maximum: "50" });
    }
    expect(deleted.schema.rootShape.fields?.get("dishes")).toMatchObject({ itemKind: "object" });
    expect(deleteTemplate(deleted, "Dish")).toBe(deleted);
});

test("deletes a template that other templates and it itself use", () => {
    const { schema, ...json } = readDocument('{ "a": 1 }');
    const link = { templateKey: "Dish" };
    const dish: Template = {
        key: "Dish",
        name: "Dish",
        value: { kind: "object", id: buildId(), fields: [] },
        shape: {},
    };
    const templates = [
        {
            ...dish,
            shape: {
                fields: new Map<string, object>([
                    ["side", link],
                    ["cm", { minimum: "1" }],
                ]),
            },
        },
        { ...dish, key: "Menu", shape: { fields: new Map<string, object>([["all", { itemTemplateKey: "Dish" }]]) } },
    ];
    const deleted = deleteTemplate({ ...json, schema: { ...schema, templates } }, "Dish");
    const kept = { fields: new Map([["cm", { minimum: "1" }]]) };
    expect(deleted.schema.templates[0].shape.fields?.get("all")).toEqual({ itemKind: "object", items: kept });
});

test("makes a template from a field or an item of a mixed list, which alone follows it", () => {
    const page = readDocument('{ "seo": { "color": "red" }, "blocks": [{ "color": "blue" }, { "color": "" }, 7] }');
    const seo = findValue(page.root, "seo");
    const block = findItem(findValue(page.root, "blocks"), 0);
    for (const holder of [seo, block]) {
        const colored = changeSettings(page, findValue(holder, "color").id, { textType: "color" });
        const edited = makeTemplate(colored, holder.id, "Look");
        expect(edited.root).toBe(page.root);
        expect(edited.schema.templates[0].shape.fields).toEqual(new Map([["color", { textType: "color" }]]));
        const limited = changeSettings(edited, findValue(holder, "color").id, { textType: "multiline" });
        expect(limited.schema.templates[0].shape.fields).toEqual(new Map([["color", { textType: "multiline" }]]));
        expect(findSharingValues(edited, holder.id)).toEqual([holder]);
    }
    const edited = makeTemplate(page, block.id, "Look");
    expect([...edited.schema.itemShapes]).toEqual([[block.id, { templateKey: "Look" }]]);
});

test("shares a setting between everything that follows a template, in a list or not", () => {
    const { document, template } = readWithTemplate('{ "looks": [{ "color": "a" }], "mixed": [1], "seo": {} }');
    const inObject = copyValue(template.value);
    const inList = copyValue(template.value);
    const inItem = copyValue(template.value);
    let page = retypeItems(document, findValue(document.root, "looks").id, template, (value) => value);
    page = linkCopy(addField(page, page.root.id, 3, "special", inObject), inObject.id, template);
    page = linkCopy(addItem(page, findValue(document.root, "mixed").id, 1, inList), inList.id, template);
    page = linkCopy(addField(page, findValue(document.root, "seo").id, 0, "look", inItem), inItem.id, template);

    const limited = changeSettings(page, findValue(inList, "color").id, { textType: "multiline" });
    const looks = findItem(findValue(document.root, "looks"), 0);
    for (const holder of [looks, inObject, inList, inItem]) {
        expect(resolveShape(limited, findValue(holder, "color").id)).toEqual({ textType: "multiline" });
    }
    expect(findSharingValues(limited, inObject.id)).toHaveLength(4);
});

test("keeps the link on a rename, copies it with a duplicate, and drops it with the field or its type", () => {
    const { page, copy } = addSpecial();
    const renamed = renameField(page, copy.id, "today");
    expect(renamed.schema.rootShape.fields).toEqual(new Map([["today", { templateKey: "Look" }]]));

    const twin = copyValue(copy);
    const doubled = copyShape(addField(page, page.root.id, 1, "twin", twin), copy.id, twin.id);
    expect(doubled.schema.rootShape.fields?.get("twin")).toEqual({ templateKey: "Look" });

    const text: JsonValue = { kind: "text", id: buildId(), text: "" };
    for (const edited of [removeEntry(page, copy.id), retypeValue(page, copy.id, text)]) {
        expect(edited.schema.rootShape.fields?.get("special")).toBeUndefined();
        expect(edited.schema.templates).toBe(page.schema.templates);
    }
});

test("has a list made of a linked object follow the template", () => {
    const { page, copy } = addSpecial();
    const wrapped = retypeValue(page, copy.id, { kind: "list", id: buildId(), items: [{ value: copyValue(copy) }] });
    expect(resolveShape(wrapped, copy.id)).toEqual({ itemTemplateKey: "Look" });
});

test("detaches one value, which keeps a copy of the settings", () => {
    const { page, copy, template } = addSpecial();
    const detached = detachFromTemplate(page, copy.id);
    expect(detached.root).toBe(page.root);
    const changed = changeSettings(detached, findValue(copy, "color").id, { textType: "multiline" });
    expect(resolveShape(changed, copy.id).fields).toEqual(new Map([["color", { textType: "multiline" }]]));
    expect(changed.schema.templates).toEqual([template]);
    expect(detachFromTemplate(detached, copy.id)).toBe(detached);

    const { document } = readWithTemplate('{ "looks": [{ "color": "a" }, { "color": "b" }] }');
    const list = findValue(document.root, "looks");
    const looks = retypeItems(document, list.id, template, (value) => value);
    const loose = detachFromTemplate(looks, findItem(list, 0).id);
    expect(loose.schema.itemShapes.get(findItem(list, 0).id)).toEqual(template.shape);
    expect(loose.schema.itemShapes.get(findItem(list, 1).id)).toEqual({ templateKey: "Look" });
});

test("attaches a detached item again, and the list with it", () => {
    const { document, template } = readWithTemplate('{ "looks": [{ "color": "a" }, null, { "color": "b" }] }');
    const list = findValue(document.root, "looks");
    const looks = retypeItems(document, list.id, template, (value) => value);
    const first = findItem(list, 0).id;
    const third = findItem(list, 2).id;

    const loose = detachFromTemplate(detachFromTemplate(looks, first), third);
    const half = attachToTemplate(loose, first, template);
    expect(resolveShape(half, list.id).itemKind).toBe("mixed");
    expect(half.schema.itemShapes.get(first)).toEqual({ templateKey: "Look" });

    const whole = attachToTemplate(half, third, template);
    expect(whole.root).toBe(document.root);
    expect(resolveShape(whole, list.id)).toMatchObject({ itemTemplateKey: "Look" });
    expect(whole.schema.itemShapes.size).toBe(0);
});

test("attaches a list of one type as a whole only when every item matches", () => {
    const alike = readWithTemplate('{ "looks": [{ "color": "a" }, { "color": "b" }] }');
    const list = findValue(alike.document.root, "looks");
    const whole = attachToTemplate(alike.document, findItem(list, 0).id, alike.template);
    expect(resolveShape(whole, list.id)).toMatchObject({ itemTemplateKey: "Look" });

    const unlike = readWithTemplate('{ "looks": [{ "color": "a" }, { "size": 1 }] }');
    const otherList = findValue(unlike.document.root, "looks");
    const alone = attachToTemplate(unlike.document, findItem(otherList, 0).id, unlike.template);
    expect(resolveShape(alone, otherList.id).itemKind).toBe("mixed");
    expect([...alone.schema.itemShapes]).toEqual([[findItem(otherList, 0).id, { templateKey: "Look" }]]);
});

test("attaches a field again, and nothing that differs from the template", () => {
    const { page, copy, template } = addSpecial();
    const loose = detachFromTemplate(page, copy.id);
    const attached = attachToTemplate(loose, copy.id, template);
    expect(attached.root).toBe(page.root);
    expect(attached.schema.rootShape).toEqual(page.schema.rootShape);

    const extra = addField(loose, copy.id, 0, "note", { kind: "text", id: buildId(), text: "" });
    expect(attachToTemplate(extra, copy.id, template)).toBe(extra);
});

test("does not follow a template of another kind", () => {
    const { page, copy } = addSpecial();
    const outside = replaceValue(page, copy.id, { kind: "null", id: copy.id }); // as after an edit by another program
    expect(resolveShape(outside, copy.id)).toEqual({ templateKey: "Look" });
});

test("makes a template from an item of a list that is the root", () => {
    const list = readDocument('[{"name": "Pie"}]');
    const edited = makeTemplate(list, findItem(list.root, 0).id, "Dish");
    expect(edited.schema.rootShape).toMatchObject({ itemTemplateKey: "Dish" });
});

test("gives a template another key when the schema file has its name already", () => {
    const list = readDocument('[{"name": "Pie"}]');
    const { id } = findItem(list.root, 0);
    const schema = { ...readSchema('{ "$defs": { "Dish": {} } }'), itemShapes: new Map() };
    const once = makeTemplate({ ...list, schema }, id, "Dish");
    const twice = makeTemplate(once, id, "Dish");
    expect(twice.schema.templates.map(({ key }) => key)).toEqual(["Dish_2", "Dish_3"]);
});

test("makes no template from a primitive value", () => {
    const menu = readDocument('{"dishes": [7]}');
    expect(makeTemplate(menu, findItem(findValue(menu.root, "dishes"), 0).id, "Dish")).toBe(menu);
});

test("remembers what the lists of a template hold, unless they differ", () => {
    const text = '[{ "tags": ["a"], "sizes": [1], "notes": [] }, { "tags": [], "sizes": ["s"], "notes": [] }]';
    const list = readDocument(text);
    const { schema } = makeTemplate(list, findItem(list.root, 0).id, "Dish");
    expect(schema.templates[0].shape.fields).toEqual(new Map([["tags", { itemKind: "text" }]]));

    const names = readDocument('{ "names": ["a"] }');
    const made = makeTemplate(names, findValue(names.root, "names").id, "Names");
    expect(made.schema.templates[0].shape).toEqual({ itemKind: "text" });
});

test("moves the settings of the items into their template, also in a list inside a list", () => {
    const trips = readDocument('[{ "stops": [{ "at": 1 }] }, { "stops": [{ "at": 2 }] }, {}]');
    const stop = findItem(findValue(findItem(trips.root, 0), "stops"), 0);
    const limited = changeSettings(trips, findValue(stop, "at").id, { maximum: "5" });
    const inner = makeTemplate(limited, stop.id, "Stop");
    expect(inner.schema.templates[0].shape.fields).toEqual(new Map([["at", { maximum: "5" }]]));
    expect(findShape(inner.schema.rootShape, [EVERY_ITEM, "stops"])).toEqual({ itemTemplateKey: "Stop" });

    const outer = makeTemplate(inner, findItem(trips.root, 0).id, "Trip");
    expect(outer.schema.rootShape).toMatchObject({ itemTemplateKey: "Trip", items: undefined });
    const otherStop = findItem(findValue(findItem(trips.root, 1), "stops"), 0);
    expect(resolveShape(outer, findValue(otherStop, "at").id)).toEqual({ maximum: "5" });
});

test("changes the settings of a template from any item, and keeps them when the field is gone", () => {
    const list = readDocument('[{ "price": 1 }]');
    const price = findValue(findItem(list.root, 0), "price");
    const menu = makeTemplate(list, findItem(list.root, 0).id, "Dish");
    const limited = changeSettings(menu, price.id, { maximum: "50" });
    expect(limited.schema.templates[0].shape.fields).toEqual(new Map([["price", { maximum: "50" }]]));
    expect(limited.schema.rootShape).toBe(menu.schema.rootShape);
    for (const edited of [removeEntry(limited, price.id), renameField(limited, price.id, "cost")]) {
        expect(edited.schema).toBe(limited.schema);
    }
});

test("reaches every list that follows a template", () => {
    const menus = followTwice();
    const lunchTags = findValue(findItem(findValue(menus.root, "lunch"), 0), "tags");
    const dinnerTags = findValue(findItem(findValue(menus.root, "dinner"), 0), "tags");
    expect(findSharingValues(menus, lunchTags.id)).toEqual([lunchTags, dinnerTags]);

    const numbered = retypeItems(menus, lunchTags.id, "number", (value) => {
        return { kind: "number", id: buildId(), text: value.kind === "text" ? value.text : "0" };
    });
    expect(writeJson(numbered)).toBe('{ "lunch": [{ "tags": [1] }], "dinner": [{ "tags": [2, 3] }, {}] }');
});

test("reaches the items of a template inside its own items", () => {
    const tree = readDocument('[{ "name": "a", "parts": [{ "name": "b", "parts": [] }] }]');
    const made = makeTemplate(tree, findItem(tree.root, 0).id, "Part");
    const parts = findValue(findItem(tree.root, 0), "parts");
    const nested = retypeItems(made, parts.id, made.schema.templates[0], (value) => value);
    const names = findSharingValues(nested, findValue(findItem(tree.root, 0), "name").id);
    expect(names).toMatchObject([{ text: "a" }, { text: "b" }]);
});

test("leaves the other lists alone when one stops following a template, and keeps its settings", () => {
    const menus = followTwice();
    const dinner = findValue(menus.root, "dinner");
    const limited = changeItemSettings(menus, findValue(findItem(dinner, 0), "tags").id, { textType: "color" });
    const { fields } = limited.schema.templates[0].shape;
    const loose = retypeItems(limited, dinner.id, "object", (value) => value);
    expect(loose.root).toBe(menus.root);
    expect(resolveShape(loose, dinner.id)).toMatchObject({ itemKind: "object", items: { fields } });
    expect(resolveShape(loose, dinner.id).itemTemplateKey).toBeUndefined();
    expect(resolveShape(loose, findValue(menus.root, "lunch").id).itemTemplateKey).toBe("Dish");
});

test("makes a list mixed when an item of another kind joins those of a template, which keep their settings", () => {
    const list = readDocument('[{ "price": 1 }]');
    const item = findItem(list.root, 0);
    const limited = changeSettings(list, findValue(item, "price").id, { maximum: "50" });
    const menu = makeTemplate(limited, item.id, "Dish");
    const added = addItem(menu, list.root.id, 1, { kind: "text", id: buildId(), text: "" });
    expect(added.schema.rootShape).toEqual({ itemKind: "mixed" });
    expect([...added.schema.itemShapes.keys()]).toEqual([item.id]);
    const misfits = { ...added, schema: menu.schema }; // as after an edit by another program
    expect([...makeMixedList(misfits, list.root.id).schema.itemShapes.keys()]).toEqual([item.id]);
    expect(resolveShape(added, findValue(item, "price").id)).toEqual({ maximum: "50" });
});

test("has a copy in an object follow the template, but not where other items have settings", () => {
    const { document, template } = readWithTemplate('{ "looks": [{}, {}] }');
    const inObject = copyValue(template.value);
    const added = linkCopy(addField(document, document.root.id, 1, "seo", inObject), inObject.id, template);
    expect(resolveShape(added, inObject.id)).toEqual(template.shape);

    const [first, second] = [0, 1].map((index) => findItem(findValue(document.root, "looks"), index));
    const taken = addField(document, first.id, 0, "x", { kind: "number", id: buildId(), text: "1" });
    const limited = changeSettings(taken, findValue(findItem(findValue(taken.root, "looks"), 0), "x").id, {
        maximum: "5",
    });
    const inItem = copyValue(template.value);
    const shared = addField(limited, second.id, 0, "x", inItem);
    expect(linkCopy(shared, inItem.id, template)).toBe(shared);
});

test.each([
    ["[]", { itemTemplateKey: "Look" }, 0],
    ["[7]", { itemKind: "mixed" }, 1],
    ["[{}]", { itemKind: "mixed" }, 1],
])("adds a copy to %s, which gets the settings %o", (text, expected, ownCount) => {
    const { document, template } = readWithTemplate(`{ "list": ${text} }`);
    const list = findValue(document.root, "list");
    const count = list.kind === "list" ? list.items.length : 0;
    const copy = copyValue(template.value);
    const added = linkCopy(addItem(document, list.id, count, copy), copy.id, template);
    expect(resolveShape(added, list.id)).toEqual(expected);
    expect(resolveShape(added, copy.id)).toEqual(template.shape);
    expect(added.schema.itemShapes.size).toBe(ownCount);
});

// lunch and dinner follow Dish
function followTwice(): JastriDocument {
    const menus = readDocument(TWO_MENUS);
    const made = makeTemplate(menus, findItem(findValue(menus.root, "lunch"), 0).id, "Dish");
    return retypeItems(made, findValue(menus.root, "dinner").id, made.schema.templates[0], (value) => value);
}

// a copy of Look in the field special
function addSpecial(): { page: JastriDocument; copy: JsonValue; template: Template } {
    const { document, template } = readWithTemplate("{}");
    const copy = copyValue(template.value);
    const page = linkCopy(addField(document, document.root.id, 0, "special", copy), copy.id, template);
    return { page, copy, template };
}

// Look has a colour
function readWithTemplate(text: string): {
    document: JastriDocument;
    template: JastriDocument["schema"]["templates"][0];
} {
    const look = readDocument('{ "look": { "color": "red" } }');
    const holder = findValue(look.root, "look");
    const colored = changeSettings(look, findValue(holder, "color").id, { textType: "color" });
    const { templates } = makeTemplate(colored, holder.id, "Look").schema;
    const document = readDocument(text);
    return { document: { ...document, schema: { ...document.schema, templates } }, template: templates[0] };
}

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

function findValue(object: JsonValue, key: string): JsonValue {
    const field = object.kind === "object" ? object.fields.find((candidate) => candidate.key === key) : undefined;
    if (field === undefined) {
        throw new Error(`The object must have the key ${key}.`);
    }
    return field.value;
}

function findItem(list: JsonValue, index: number): JsonValue {
    if (list.kind !== "list") {
        throw new Error("The value must be a list.");
    }
    return list.items[index].value;
}

test("keeps the description of a field while it follows a template, and after", () => {
    const menu = readDocument('{ "special": { "name": "Pie" } }');
    const { id } = findValue(menu.root, "special");
    const described = changeFieldSettings(menu, id, { description: "Changes daily" });

    const linked = makeTemplate(described, id, "Dish");
    expect(linked.schema.rootShape.fields?.get("special")).toEqual({
        description: "Changes daily",
        templateKey: "Dish",
    });
    expect(linked.schema.templates[0].shape.description).toBeUndefined();

    const detached = detachFromTemplate(linked, id);
    expect(detached.schema.rootShape.fields?.get("special")).toEqual({ description: "Changes daily" });
    const attached = attachToTemplate(detached, id, detached.schema.templates[0]);
    expect(attached.schema.rootShape.fields?.get("special")).toEqual({
        description: "Changes daily",
        templateKey: "Dish",
    });
    expect(deleteTemplate(attached, "Dish").schema.rootShape.fields?.get("special")).toEqual({
        description: "Changes daily",
    });
});

test("describes the same field in every copy of a template", () => {
    const menu = readDocument(DISHES);
    const dishes = findValue(menu.root, "dishes");
    const made = makeTemplate(menu, findItem(dishes, 0).id, "Dish");
    const name = findValue(findItem(dishes, 1), "name");
    const described = changeFieldSettings(made, name.id, { description: "On the menu" });
    expect(described.schema.templates[0].shape.fields?.get("name")).toEqual({ description: "On the menu" });
});

test("gives a detached field no description of the template", () => {
    const menu = readDocument('{ "special": { "name": "Pie" } }');
    const { id } = findValue(menu.root, "special");
    const linked = makeTemplate(changeFieldSettings(menu, id, { description: "Changes daily" }), id, "Dish");
    const [template] = linked.schema.templates;
    const described = { ...template, shape: { ...template.shape, description: "On the menu" } };
    const file = { ...linked, schema: { ...linked.schema, templates: [described] } };

    const expected = { description: "Changes daily" };
    expect(detachFromTemplate(file, id).schema.rootShape.fields?.get("special")).toEqual(expected);
    expect(deleteTemplate(file, "Dish").schema.rootShape.fields?.get("special")).toEqual(expected);
});
