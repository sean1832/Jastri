import { expect, test } from "vitest";
import { buildDocument } from "../document/document";
import type { JastriDocument } from "../document/document";
import { changeSettings, replaceValue } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import { makeTemplate } from "../document/template-edits";
import { buildTemplatePage } from "../document/template-page";
import type { Field } from "../document/value";
import { isRememberedField, leaveOutBlankField } from "./remembered-field";

// the template gets its fields from the special dish
function openSpecial(): { document: JastriDocument; fields: readonly Field[] } {
    const document = buildDocument(readJson('{ "special": { "name": "Pie", "price": 5, "link": "x" } }'));
    const special = document.root.kind === "object" ? document.root.fields[0].value : document.root;
    return {
        document: makeTemplate(document, special.id, "Dish"),
        fields: special.kind === "object" ? special.fields : [],
    };
}

test("leaves out a cleared number that the template remembers", () => {
    const { document, fields } = openSpecial();
    const { id } = fields[1].value;
    const cleared = replaceValue(document, id, { kind: "null", id });

    expect(leaveOutBlankField(document, id)).toBeNull();
    const clearing = leaveOutBlankField(cleared, id);
    expect(clearing && writeJson(clearing.document)).toBe('{ "special": { "name": "Pie", "link": "x" } }');
    expect(clearing?.clearedField.field).toMatchObject({ key: "price", value: { kind: "number", id } });
});

test("leaves out an empty URL, and keeps an empty text", () => {
    const { document, fields } = openSpecial();
    const [name, , link] = fields.map(({ value }) => value.id);
    const typed = changeSettings(document, link, { textType: "url" });

    const emptyLink = replaceValue(typed, link, { kind: "text", id: link, text: "" });
    expect(leaveOutBlankField(emptyLink, link)).not.toBeNull();
    const emptyName = replaceValue(typed, name, { kind: "text", id: name, text: "" });
    expect(leaveOutBlankField(emptyName, name)).toBeNull();
});

test("keeps a cleared number outside a template", () => {
    const document = buildDocument(readJson('{ "port": null }'));
    const id = document.root.kind === "object" ? document.root.fields[0].value.id : -1;
    expect(leaveOutBlankField(document, id)).toBeNull();
});

test("keeps the fields of the template itself", () => {
    const { document } = openSpecial();
    const [template] = document.schema.templates;
    const page = buildTemplatePage(document, template);
    const id = template.value.kind === "object" ? template.value.fields[1].value.id : -1;

    const cleared = replaceValue(page, id, { kind: "null", id });
    expect(isRememberedField(page, id, template.key)).toBe(false);
    expect(leaveOutBlankField(cleared, id, template.key)).toBeNull();
});
