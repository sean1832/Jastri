import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeFieldSettings, changeItemSettings, changeSettings, resolveShape } from "./edits";
import { moveEntryInto } from "./entry-move";
import type { EntryMove } from "./entry-move";
import { readJson, writeJson } from "./json";
import { toggleLock } from "./lock";
import { makeMixedList } from "./shape-home";
import { makeTemplate } from "./template-edits";
import { buildId } from "./value";
import type { JsonValue } from "./value";

function readDocument(text: string): JastriDocument {
    return buildDocument(readJson(text));
}

/** Value that some keys and item numbers lead to. */
function findAt({ root }: JastriDocument, ...steps: (string | number)[]): JsonValue {
    let value = root;
    for (const step of steps) {
        const entries = value.kind === "object" ? value.fields : value.kind === "list" ? value.items : [];
        const entry = entries.find((other, index) => ("key" in other ? other.key === step : index === step));
        if (entry === undefined) {
            throw new Error(`The document must hold ${step}.`);
        }
        value = entry.value;
    }
    return value;
}

type Steps = readonly (string | number)[];

function move(document: JastriDocument, from: Steps, to: Steps, index = 0): EntryMove {
    return moveEntryInto(document, findAt(document, ...from).id, findAt(document, ...to).id, index, "new_field");
}

function moveText(text: string, from: Steps, to: Steps, index = 0): string {
    return writeJson(move(readDocument(text), from, to, index).document);
}

test("moves a field between objects, and keeps its key and the id of its value", () => {
    const file = readDocument('{ "a": { "x": 1, "y": 2 }, "b": { "z": 3 } }');
    const { document, hasLostSettings } = move(file, ["a", "x"], ["b"], 1);
    expect(writeJson(document)).toBe('{ "a": { "y": 2 }, "b": { "z": 3, "x": 1 } }');
    expect(findAt(document, "b", "x").id).toBe(findAt(file, "a", "x").id);
    expect(hasLostSettings).toBe(false);
});

test("keeps the key of a field even when the object has it already", () => {
    expect(moveText('{ "a": { "x": 1 }, "x": 2 }', ["a", "x"], [], 2)).toBe('{ "a": {}, "x": 2, "x": 1 }');
});

test("drops the key of a field in a list, and gives an item one in an object", () => {
    expect(moveText('{ "x": 1, "list": [2] }', ["x"], ["list"], 1)).toBe('{ "list": [2, 1] }');
    expect(moveText('{ "x": 1, "list": [2] }', ["list", 0], [], 0)).toBe('{ "new_field": 2, "x": 1, "list": [] }');
});

test("moves a converted value, and leaves the list it was in with its type", () => {
    const file = readDocument('{ "numbers": [5], "texts": ["a"] }');
    const five = findAt(file, "numbers", 0);
    const texts = findAt(file, "texts");
    const newValue: JsonValue = { kind: "text", id: buildId(), text: "5" };
    const { document } = moveEntryInto(file, five.id, texts.id, 1, "", newValue);
    expect(writeJson(document)).toBe('{ "numbers": [], "texts": ["a", "5"] }');
    expect(findAt(document, "texts", 1).id).toBe(five.id);
    expect(resolveShape(document, findAt(file, "numbers").id).itemKind).toBe("number");
});

test("does not move a value into itself", () => {
    const file = readDocument('{ "a": { "b": {} } }');
    expect(move(file, ["a"], ["a", "b"]).document).toBe(file);
    expect(move(file, ["a"], ["a"]).document).toBe(file);
    expect(moveEntryInto(file, -1, file.root.id, 0, "x").document).toBe(file);
    expect(moveEntryInto(file, findAt(file, "a").id, -1, 0, "x").document).toBe(file);
});

const NESTED = `{
  "a": {
    "b": {
      // in dollars
      "price": {
        "net": 1.0 // before tax
      }, // fixed
      "stock": 3
    }
  },
  "empty": {},
  "ports": [80, 443]
}
`;

test("indents a value and its comments for the new depth", () => {
    expect(moveText(NESTED, ["a", "b", "price"], [], 1)).toBe(`{
  "a": {
    "b": {
      "stock": 3
    }
  },
  // in dollars
  "price": {
    "net": 1.0 // before tax
  }, // fixed
  "empty": {},
  "ports": [80, 443]
}
`);
});

test("opens an empty object for a field with comments, and for one without", () => {
    const moved = moveText(NESTED, ["a", "b", "price"], ["empty"]);
    expect(moved).toContain(`  "empty": {
    // in dollars
    "price": {
      "net": 1.0 // before tax
    } // fixed
  },`);
    expect(moveText(NESTED, ["a", "b", "stock"], ["empty"])).toContain('  "empty": {\n    "stock": 3\n  },');
});

test("puts a value from its own line into a list on one line, and the other way round", () => {
    expect(moveText(NESTED, ["a", "b", "stock"], ["ports"], 1)).toContain('"ports": [80, 3, 443]');
    expect(moveText(NESTED, ["ports", 0], ["a", "b"], 2)).toContain('      "stock": 3,\n      "new_field": 80\n');
});

test("does not let a line comment hide the next item", () => {
    const moved = moveText('{\n  "x": 1, // one\n  "list": [2, 3]\n}', ["x"], ["list"], 1);
    expect(moved).toContain("// one");
    expect(findAt(readDocument(moved), "list", 2)).toMatchObject({ kind: "number", text: "3" });
});

test("takes the settings along, those inside the value included", () => {
    const file = readDocument('{ "a": { "x": 1, "in": { "y": 2 } }, "b": {} }');
    const withLimit = changeSettings(file, findAt(file, "a", "x").id, { minimum: "0" });
    const described = changeFieldSettings(withLimit, findAt(file, "a", "x").id, { description: "Size" });
    const all = changeSettings(described, findAt(file, "a", "in", "y").id, { maximum: "9" });
    const moved = move(all, ["a", "x"], ["b"]);
    expect(resolveShape(moved.document, findAt(file, "a", "x").id)).toMatchObject({
        minimum: "0",
        description: "Size",
    });
    expect(moved.hasLostSettings).toBe(false);
    const inner = move(moved.document, ["a", "in"], ["b"]);
    expect(resolveShape(inner.document, findAt(file, "a", "in", "y").id).maximum).toBe("9");
    expect(inner.hasLostSettings).toBe(false);
});

test("takes the settings of the items in a mixed list inside the value along", () => {
    const file = readDocument('{ "a": { "list": [1, "x"] }, "b": {} }');
    const itemId = findAt(file, "a", "list", 0).id;
    const mixed = changeSettings(makeMixedList(file, findAt(file, "a", "list").id), itemId, { minimum: "0" });
    const moved = move(mixed, ["a", "list"], ["b"]);
    expect(resolveShape(moved.document, itemId).minimum).toBe("0");
    expect(moved.hasLostSettings).toBe(false);
});

test("tells when the settings of the new place count", () => {
    const file = readDocument('{ "x": 1, "list": [2, 3] }');
    const xId = findAt(file, "x").id;
    const limited = changeSettings(file, xId, { minimum: "0" });
    const typed = changeItemSettings(limited, findAt(file, "list").id, { minimum: "1" });
    const moved = move(typed, ["x"], ["list"]);
    expect(resolveShape(moved.document, xId).minimum).toBe("1");
    expect(moved.hasLostSettings).toBe(true);

    const same = changeItemSettings(limited, findAt(file, "list").id, { minimum: "0" });
    expect(move(same, ["x"], ["list"]).hasLostSettings).toBe(false);
});

test("tells when an item loses the description of its field", () => {
    const file = readDocument('{ "x": 1, "list": [] }');
    const described = changeFieldSettings(file, findAt(file, "x").id, { description: "Size" });
    expect(move(described, ["x"], ["list"]).hasLostSettings).toBe(true);
});

test("keeps the link to a template", () => {
    const file = readDocument('{ "dishes": [{ "name": "Pie" }, { "name": "Tea" }], "extra": {}, "list": [1] }');
    const menu = makeTemplate(file, findAt(file, "dishes", 0).id, "Dish");
    const pieId = findAt(file, "dishes", 0).id;
    for (const target of ["extra", "list"]) {
        const moved = move(menu, ["dishes", 0], [target]);
        expect(moved.hasLostSettings).toBe(false);
        const back = moveEntryInto(moved.document, pieId, findAt(file, "dishes").id, 0, "x");
        expect(back.hasLostSettings).toBe(false);
        expect(writeJson(back.document)).toBe(writeJson(menu));
    }
});

test("keeps the item type of a locked list that gets empty", () => {
    const file = toggleLock(readDocument('{ "a": [1], "b": [2] }'));
    const { document } = move(file, ["a", 0], ["b"], 1);
    expect(writeJson(document)).toBe('{ "a": [], "b": [2, 1] }');
    expect(resolveShape(document, findAt(file, "a").id).itemKind).toBe("number");
});
