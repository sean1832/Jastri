import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import { readJson } from "../document/json";
import { findFormulaDetails } from "../document/results";
import type { FormulaDetails } from "../document/results";
import { findItemCompletion } from "../formula/item-completion";
import { buildItemOffer, findLostItems } from "./item-choices";

const ORDER = `{
  "drink": "Tea",
  "limit": 3,
  "box": { "width": 2 },
  "lines": [
    { "name": "Coffee", "size": "M", "price": 3.5 },
    { "name": "Tea", "size": "S", "price": 3 },
    { "name": "Tea", "size": "L", "price": 4 }
  ],
  "scores": [7, 9, 7],
  "total": 0
}`;

function readDetails(): FormulaDetails {
    const { root, schema } = buildDocument(readJson(ORDER));
    if (root.kind !== "object") {
        throw new Error("The root must be an object.");
    }
    return findFormulaDetails(root, { shape: schema.rootShape, templates: [] }, "total");
}

// names and details of the choices at the caret `|`. Null for no list
function offer(marked: string): readonly string[] | null {
    const completion = findItemCompletion(marked.replace("|", ""), marked.indexOf("|"));
    const found = completion && buildItemOffer(completion, readDetails().fields);
    return found && found.choices.map(({ name, detail }) => `${name} / ${detail}`);
}

test("offers the items with what tells them apart, then the fields to find one by", () => {
    expect(offer("lines[|]")).toEqual([
        'name: "Coffee" / size: "M", price: 3.5',
        'name: "Tea", size: "S" / price: 3',
        'name: "Tea", size: "L" / price: 4',
        "name / find by this field",
        "size / find by this field",
        "price / find by this field",
    ]);
    expect(offer("scores[|]")).toEqual(["0 / 7", "1 / 9", "2 / 7"]);
});

test("searches the values of the items in any order", () => {
    expect(offer("lines[l tea|]")).toEqual(['name: "Tea", size: "L" / price: 4']);
    expect(offer("lines[3.5|]")).toEqual(['name: "Coffee" / size: "M", price: 3.5']);
    expect(offer("lines[pri|]")).toEqual(["price / find by this field"]);
    expect(offer("lines[cocoa|]")).toBeNull();
});

test("offers nothing for an index that is there", () => {
    expect(offer("lines[2|]")).toBeNull();
    expect(offer("scores[9|]")).toEqual(["1 / 9"]);
});

test("offers the values of a field, then the fields beside the list of that type", () => {
    expect(offer("lines[name: |]")).toEqual(["Coffee / ", "Tea / 2 items", 'drink / "Tea"', "box / {1}"]);
    expect(offer("lines[price: |]")).toEqual(["3.5 / ", "3 / ", "4 / ", "limit / 3", "box / {1}"]);
    expect(offer('lines[name: "c|"]')).toEqual(["Coffee / "]);
});

test("offers what is left after the fields before it", () => {
    expect(offer('lines[name: "Tea", |]')).toEqual(["size / find by this field", "price / find by this field"]);
    expect(offer('lines[name: "Tea", size: |]')).toEqual(["S / ", "L / ", 'drink / "Tea"', "box / {1}"]);
});

test("offers nothing after a whole value that several items have", () => {
    expect(offer('lines[name: "Tea|"]')).toBeNull();
    expect(offer('lines[name: "Coffee|"]')).toEqual(["Coffee / "]); // Enter then goes past the bracket
});

test("finds the brackets that name no single item", () => {
    const text = 'lines[name: "Tea"].price + lines[0].price + lines[name: "Cocoa"].price + drink[0]';
    expect(findLostItems(text, readDetails())).toEqual([
        { listName: "lines", start: 6, end: 17 },
        { listName: "lines", start: text.indexOf('name: "Cocoa"'), end: text.indexOf("].price + drink") },
    ]);
});
