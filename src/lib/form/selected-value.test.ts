import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeFieldSettings, changeSettings } from "../document/edits";
import { readJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import { buildTemplatePage } from "../document/template-page";
import type { JsonValue } from "../document/value";
import { findSelectedValue } from "./selected-value";

function openJson(json: string): JastriDocument {
    return buildDocument(readJson(json));
}

/** Value at a path of keys and item numbers. */
function findAt(value: JsonValue, ...path: (string | number)[]): JsonValue {
    let found: JsonValue | undefined = value;
    for (const step of path) {
        if (found?.kind === "object") {
            found = found.fields.find(({ key }) => key === step)?.value;
        } else if (found?.kind === "list") {
            found = found.items[Number(step)]?.value;
        }
    }
    if (found === undefined) {
        throw new Error(`${path.join(" > ")} must be in the file.`);
    }
    return found;
}

test("gives the name and settings of a field", () => {
    const document = openJson('{ "port": 80 }');
    const { id } = findAt(document.root, "port");

    const selected = findSelectedValue(changeSettings(document, id, { minimum: "1" }), id);

    expect(selected).toMatchObject({
        name: "port",
        field: {},
        value: { kind: "number", text: "80" },
        shape: { minimum: "1" },
    });
    expect(selected?.reach).toBeUndefined();
});

test("names an item by its number or its title", () => {
    const { root, schema } = openJson('{ "sizes": [1, 2], "dishes": [{ "name": "Pie" }] }');

    expect(findSelectedValue({ root, schema }, findAt(root, "sizes", 1).id)?.name).toBe("Item 2");
    expect(findSelectedValue({ root, schema }, findAt(root, "dishes", 0).id)?.name).toBe("Pie");
});

test("tells that the settings in a list of one type reach every item", () => {
    const { root, schema } = openJson('{ "sizes": [1, 2], "mixed": [1, "a"] }');

    expect(findSelectedValue({ root, schema }, findAt(root, "sizes", 0).id)?.reach).toBe("Applies to every item");
    expect(findSelectedValue({ root, schema }, findAt(root, "mixed", 0).id)?.reach).toBeUndefined();
});

test("tells the template that the settings reach, in a copy and on its own page", () => {
    const document = openJson('{ "dishes": [{ "price": 4 }] }');
    const made = makeTemplate(document, findAt(document.root, "dishes", 0).id, "Dish");
    const [template] = made.schema.templates;
    const page = buildTemplatePage(made, template);

    const priceInCopy = findAt(made.root, "dishes", 0, "price").id;
    const priceOnPage = findAt(page.root, "price").id;

    expect(findSelectedValue(made, priceInCopy)?.reach).toBe("Applies to every Dish");
    expect(findSelectedValue(page, priceOnPage, template)?.reach).toBe("Applies to every Dish");
});

test("tells a field of an item, which can be unique, from any other field", () => {
    const { root, schema } = openJson(
        '{ "name": "", "parts": [{ "code": 1, "size": { "width": 2 } }], "mixed": [{ "code": 1 }, 2] }',
    );
    const isItemField = (...path: (string | number)[]): boolean | undefined =>
        findSelectedValue({ root, schema }, findAt(root, ...path).id)?.isItemField;

    expect(isItemField("parts", 0, "code")).toBe(true);
    expect(isItemField("name")).toBe(false);
    expect(isItemField("parts", 0, "size", "width")).toBe(false);
    expect(isItemField("mixed", 0, "code")).toBe(false);
    expect(isItemField("parts", 0)).toBeUndefined();
});

test("takes a field of a template as one of an item, in a copy and on its own page", () => {
    const document = openJson('{ "special": { "code": 4 } }');
    const made = makeTemplate(document, findAt(document.root, "special").id, "Dish");
    const [template] = made.schema.templates;
    const page = buildTemplatePage(made, template);

    expect(findSelectedValue(made, findAt(made.root, "special", "code").id)?.isItemField).toBe(true);
    expect(findSelectedValue(page, findAt(page.root, "code").id, template)?.isItemField).toBe(true);
});

test("shows a file that holds a single value", () => {
    const { root, schema } = openJson("5");

    expect(findSelectedValue({ root, schema }, root.id)).toMatchObject({ name: "Value", value: { text: "5" } });
});

test("finds nothing for a value that is not in the file", () => {
    expect(findSelectedValue(openJson("{}"), -1)).toBeUndefined();
});

test("gives the description of a field, and tells what it reaches", () => {
    const document = openJson('{ "special": { "name": "Pie" } }');
    const special = findAt(document.root, "special").id;
    const name = findAt(document.root, "special", "name").id;
    const made = makeTemplate(
        changeFieldSettings(document, special, { description: "Changes daily" }),
        special,
        "Dish",
    );

    expect(findSelectedValue(made, special)).toMatchObject({
        name: "special",
        field: { description: "Changes daily" },
    });
    expect(findSelectedValue(made, special)?.reach).toBeUndefined(); // the description is not in the template
    expect(findSelectedValue(made, name)?.reach).toBe("Applies to every Dish");
});
