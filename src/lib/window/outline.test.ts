import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { readJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import type { JsonValue } from "../document/value";
import { LINES_STEP, buildOutline, findPathIds } from "./outline";
import type { MoreLine, OutlineLine, OutlineView } from "./outline";

const CLOSED: OutlineView = { openIds: new Set(), lineCounts: new Map() };

function parse(json: string): JastriDocument {
    return buildDocument(readJson(json));
}

/** Value at a way of places from the root, each from 0. */
function findValue(root: JsonValue, ...places: number[]): JsonValue {
    let value = root;
    for (const place of places) {
        if (value.kind !== "object" && value.kind !== "list") {
            throw new Error("Every place must be in an object or list.");
        }
        value = (value.kind === "object" ? value.fields : value.items)[place].value;
    }
    return value;
}

/** Lines as indented text, with ">" for a closed line and "v" for an open one. */
function draw(lines: readonly (OutlineLine | MoreLine)[]): string[] {
    return lines.map((line) => {
        const indentation = "  ".repeat(line.depth);
        if (line.kind === "more") {
            return `${indentation}${line.hiddenCount} more`;
        }
        const chevrons = new Map([
            [true, "v "],
            [false, "> "],
        ]);
        const chevron = line.isOpen === undefined ? "" : chevrons.get(line.isOpen);
        const count = line.value.kind === "list" ? ` ${line.value.items.length}` : "";
        return `${indentation}${chevron}${line.label}${count}`;
    });
}

test("shows objects and lists, without primitive values", () => {
    const document = parse(
        '{ "title": "Menu", "supplier": { "name": "Mill" }, "colours": ["red", "blue"], "stock": 12 }',
    );

    expect(draw(buildOutline(document, CLOSED))).toEqual(["supplier", "colours 2"]);
});

test("shows what is inside an opened line only", () => {
    const document = parse('{ "supplier": { "address": { "geo": {} } }, "dishes": [{ "size": {} }] }');
    const supplier = findValue(document.root, 0);
    const address = findValue(document.root, 0, 0);

    expect(draw(buildOutline(document, CLOSED))).toEqual(["> supplier", "> dishes 1"]);
    expect(draw(buildOutline(document, { ...CLOSED, openIds: new Set([supplier.id]) }))).toEqual([
        "v supplier",
        "  > address",
        "> dishes 1",
    ]);
    // an open line in a closed one stays out of view
    expect(draw(buildOutline(document, { ...CLOSED, openIds: new Set([address.id]) }))).toEqual([
        "> supplier",
        "> dishes 1",
    ]);
});

test("tells the way to each line, the root first", () => {
    const { root, schema } = parse('{ "supplier": { "address": {} } }');
    const supplier = findValue(root, 0);
    const address = findValue(root, 0, 0);

    const lines = buildOutline({ root, schema }, { ...CLOSED, openIds: new Set([supplier.id]) });

    expect(lines.map((line) => line.kind === "value" && line.place)).toEqual([
        { valueId: supplier.id, containerIds: [root.id] },
        { valueId: address.id, containerIds: [root.id, supplier.id] },
    ]);
});

test("names an item by its title, else by its template and number", () => {
    const parsed = parse('{ "dishes": [{ "name": "Pie" }, { "name": "" }] }');
    const document = makeTemplate(parsed, findValue(parsed.root, 0, 0).id, "Dish");
    const dishes = findValue(document.root, 0);

    expect(draw(buildOutline(document, { ...CLOSED, openIds: new Set([dishes.id]) }))).toEqual([
        "v dishes 2",
        "  Pie",
        "  Dish [1]",
    ]);
});

test("shows a long list in steps, and counts only objects and lists", () => {
    const items = Array.from({ length: LINES_STEP + 3 }, () => "{}");
    const document = parse(`[1, ${items.join(", ")}, 2]`);
    const lineCounts = new Map([[document.root.id, LINES_STEP * 2]]);

    const firstLines = buildOutline(document, CLOSED);
    const allLines = buildOutline(document, { ...CLOSED, lineCounts });

    expect(firstLines).toHaveLength(LINES_STEP + 1);
    expect(draw(firstLines).at(-1)).toBe("3 more");
    expect(allLines).toHaveLength(LINES_STEP + 3);
    expect(allLines.every(({ kind }) => kind === "value")).toBe(true);
});

test("has no lines for a file that is one primitive value", () => {
    expect(buildOutline(parse("12"), CLOSED)).toEqual([]);
});

test("finds the ids on the way to a value", () => {
    const { root } = parse('{ "title": "Menu", "supplier": { "tags": ["a", "b"] } }');
    const supplier = findValue(root, 1);
    const tags = findValue(root, 1, 0);
    const lastTag = findValue(root, 1, 0, 1);

    expect(findPathIds(root, lastTag.id)).toEqual([root.id, supplier.id, tags.id, lastTag.id]);
    expect(findPathIds(root, root.id)).toEqual([root.id]);
    expect(findPathIds(root, -1)).toEqual([]);
});
