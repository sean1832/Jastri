import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { findProblems } from "../document/problems";
import { readJson } from "../document/json";
import { resolveSavedSchema } from "../document/saved-schema";
import { readSchema } from "../document/schema";
import { buildProblemPath } from "./problem-path";

const REQUIRED_PRICE = { properties: { price: { type: "number" } }, required: ["price"] };

/** Message and path of each problem in a file. */
function findPaths(json: string, sidecar: object): string[] {
    const file = readJson(json);
    const { schema } = resolveSavedSchema(file.root, readSchema(JSON.stringify(sidecar)));
    const content = buildDocument(file, schema);
    return findProblems(content).map(({ message, containerIds }) => {
        return `${message} ${buildProblemPath(content, containerIds)}`.trim();
    });
}

test("names the groups and lists around a problem as their rows do", () => {
    const sidecar = { properties: { menu: { properties: { dishes: { items: REQUIRED_PRICE } } } } };
    const json = '{"menu": {"dishes": [{"name": "Pie"}, {"price": 2}, {"size": 3}]}}';
    expect(findPaths(json, sidecar)).toEqual([
        "price must be filled in. menu > dishes > Pie",
        "price must be filled in. menu > dishes > Item 3",
    ]);
});

test("calls an item without a name after its template", () => {
    const sidecar = {
        properties: { dishes: { items: { $ref: "#/$defs/Dish" } } },
        $defs: { Dish: { title: "Dish", default: { price: 0 }, ...REQUIRED_PRICE } },
    };
    expect(findPaths('{"dishes": [{}]}', sidecar)).toEqual(["price must be filled in. dishes > Dish 1"]);
});

test("has no path for a problem at the top of the file", () => {
    expect(findPaths("{}", REQUIRED_PRICE)).toEqual(["price must be filled in."]);
});
