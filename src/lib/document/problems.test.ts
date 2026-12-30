import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { readJson } from "./json";
import { findProblems } from "./problems";
import type { FoundProblem } from "./problems";
import type { Shape } from "./shape";
import type { Template } from "./template";
import type { Entry, JsonValue } from "./value";

const [dishValue] = [readJson('{ "name": "", "price": 0 }').root];
const DISH_SHAPE: Shape = {
    fields: new Map<string, Shape>([
        ["name", { isRequired: true }],
        ["price", { isRequired: true, minimum: "1" }],
    ]),
};

function readDocument(json: string, rootShape: Shape = {}, templates: readonly Template[] = []): JastriDocument {
    const document = buildDocument(readJson(json));
    return { ...document, schema: { ...document.schema, rootShape, templates } };
}

function buildDish(): Template {
    if (dishValue.kind !== "object") {
        throw new Error("The template must be an object.");
    }
    return { key: "Dish", name: "Dish", value: dishValue, shape: DISH_SHAPE };
}

function findMessages(document: JastriDocument): string[] {
    return findProblems(document).map(({ message }) => message);
}

// keys and item numbers on the way to a problem
function findSteps({ root }: JastriDocument, { containerIds, valueId, missingKey }: FoundProblem): string {
    const steps: string[] = [];
    let value: JsonValue = root;
    for (const id of [...containerIds.slice(1), ...(valueId === undefined ? [] : [valueId])]) {
        const entries: readonly Entry[] =
            value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
        const index = entries.findIndex((entry) => entry.value.id === id);
        const entry = entries[index];
        steps.push("key" in entry ? entry.key : String(index));
        value = entry.value;
    }
    return [...steps, ...(missingKey === undefined ? [] : [`${missingKey}?`])].join(" > ");
}

test("finds nothing in a file without settings", () => {
    expect(findProblems(readDocument('{ "name": "", "tags": [null, 1, "a"], "size": {} }'))).toEqual([]);
});

test("finds the problems of a template in every copy, in file order", () => {
    const rootShape: Shape = {
        fields: new Map<string, Shape>([
            ["special", { templateKey: "Dish" }],
            ["dishes", { itemTemplateKey: "Dish" }],
        ]),
    };
    const json =
        '{ "special": { "price": 0 }, "dishes": [{ "name": "Pie", "price": 3 }, { "name": "", "price": 5 }, 7] }';
    const document = readDocument(json, rootShape, [buildDish()]);
    const problems = findProblems(document);
    expect(problems.map((problem) => [findSteps(document, problem), problem.message])).toEqual([
        ["special > price", "price must be 1 or more."],
        ["special > name?", "name must be filled in."],
        ["dishes > 1 > name", "name must be filled in."],
        ["dishes > 2", "Item must be an object."],
    ]);
});

test("finds a required field that an object without a template lacks", () => {
    const itemShape: Shape = { fields: new Map([["port", { isRequired: true }]]) };
    const rootShape: Shape = { fields: new Map([["servers", { itemKind: "object", items: itemShape }]]) };
    const document = readDocument('{ "servers": [{ "port": 80 }, { "host": "x" }] }', rootShape);
    const problems = findProblems(document);
    expect(problems.map((problem) => findSteps(document, problem))).toEqual(["servers > 1 > port?"]);
});

test("finds a repeated key, beside the problem of its value", () => {
    const rootShape: Shape = { fields: new Map([["a", { maximum: "5" }]]) };
    const document = readDocument('{ "a": 1, "b": 2, "a": 9, "": 0, "": 0 }', rootShape);
    expect(findMessages(document)).toEqual([
        "a must be unique in its object.",
        "a must be 5 or less.",
        '"" must be unique in its object.',
    ]);
    expect(findProblems(document).map(({ isKeyProblem }) => isKeyProblem)).toEqual([true, undefined, true]);
});

test("finds the problem of an item with settings of its own", () => {
    const document = readDocument('["red", "#ff0000"]', { itemKind: "mixed" });
    const { root, schema } = document;
    const ids = root.kind === "list" ? root.items.map(({ value }) => value.id) : [];
    const itemShapes = new Map(ids.map((id) => [id, { textType: "color" } satisfies Shape]));
    expect(findMessages({ ...document, schema: { ...schema, itemShapes } })).toEqual([
        "Item must be a hex or RGB colour, such as #3994bc or rgb(57, 148, 188).",
    ]);
});

test("finds the problem of a file that holds a single value", () => {
    const document = readDocument("5", { maximum: "3" });
    expect(findProblems(document)).toEqual([
        { message: "Value must be 3 or less.", valueId: document.root.id, containerIds: [] },
    ]);
});
