import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson } from "../document/json";
import { findProblems } from "../document/problems";
import type { Shape } from "../document/shape";
import { buildProblemPath } from "./problem-path";

const PRICE_OBJECT: Shape = { fields: new Map([["price", { isRequired: true, maximum: "50" }]]) };
const PRICE_LIST: Shape = { itemKind: "object", items: PRICE_OBJECT };

/** Path of each problem in a file. */
function findPaths(json: string, rootShape: Shape): string[] {
    const document = buildDocument(readJson(json));
    const problems = findProblems({ ...document, schema: { ...document.schema, rootShape } });
    return problems.map((problem) => buildProblemPath(document.root, problem));
}

test("counts the items around a field from 0", () => {
    const menuShape: Shape = { fields: new Map([["dishes", PRICE_LIST]]) };
    const json = '{"menu": {"dishes": [{"price": 80}, {"price": 2}, {"name": "Pie"}]}}';
    expect(findPaths(json, { fields: new Map([["menu", menuShape]]) })).toEqual([
        "menu > dishes[0]",
        "menu > dishes[2]",
    ]);
});

test("ends with the item that has the problem itself", () => {
    expect(findPaths('[{ "price": 1 }, 7]', PRICE_LIST)).toEqual(["[1]"]);
    expect(findPaths("[[1], [2, 60]]", { items: { items: { maximum: "50" } } })).toEqual(["[1][1]"]);
});

test("shows an object with an empty key", () => {
    expect(findPaths('{"": {}}', { fields: new Map([["", PRICE_OBJECT]]) })).toEqual(['""']);
});

test("is empty for a field at the top of the file and for the root", () => {
    expect(findPaths('{"price": 80}', PRICE_OBJECT)).toEqual([""]);
    expect(findPaths("80", { maximum: "50" })).toEqual([""]);
});
