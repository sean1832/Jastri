import { expect, test } from "vitest";
import { buildDocument } from "./document";
import type { JastriDocument } from "./document";
import { changeSettings, resolveShape } from "./edits";
import { changePathStyle, moveFilePaths } from "./file-paths";
import { readJson, writeJson } from "./json";
import { makeTemplate } from "./template-edits";
import type { JsonValue } from "./value";

const FOLDER = "D:\\site";
const DISHES = '[{ "image": "images/cup.png" }, { "image": "E:\\\\pie.png" }, { "image": "" }]';

test("rewrites the paths of every item with the style of their field", () => {
    const { document, id } = readDishes();
    const full = changePathStyle(document, id, { isFullPath: true }, FOLDER);
    expect(readImages(full.document)).toEqual(["D:\\site\\images\\cup.png", "E:\\pie.png", ""]);
    expect(full.changedCount).toBe(1);
    expect(resolveShape(full.document, id)).toMatchObject({ textType: "filePath", isFullPath: true });
    const relative = changePathStyle(full.document, id, {}, FOLDER);
    expect(readImages(relative.document)).toEqual(["images/cup.png", "E:\\pie.png", ""]);
    expect(resolveShape(relative.document, id).isFullPath).toBeUndefined();
});

test("changes only the setting while the JSON file was never saved", () => {
    const { document, id } = readDishes();
    const full = changePathStyle(document, id, { isFullPath: true }, null);
    expect(full.changedCount).toBe(0);
    expect(full.document.root).toBe(document.root);
    expect(resolveShape(full.document, id).isFullPath).toBe(true);
});

test("changes nothing for the style that a field has, or for an unknown id", () => {
    const { document, id } = readDishes();
    expect(changePathStyle(document, id, {}, FOLDER).document).toBe(document);
    expect(changePathStyle(document, -1, { isFullPath: true }, FOLDER).document).toBe(document);
});

test("rewrites the data and the default of a template from its page", () => {
    const { document, template, pathOnPage } = makeDishTemplate();
    const full = changePathStyle(document, pathOnPage.id, { isFullPath: true }, FOLDER, template.key);
    expect(readImages(full.document)[0]).toBe("D:\\site\\images\\cup.png");
    expect(readDefault(full.document)).toBe("D:\\site\\images\\none.png");
    expect(full.changedCount).toBe(2);
});

test("leads every relative path to the same file from another folder, also in a template", () => {
    const { document } = makeDishTemplate();
    const moved = moveFilePaths(document, FOLDER, "D:\\copy");
    expect(readImages(moved.document)).toEqual(["../site/images/cup.png", "E:\\pie.png", ""]);
    expect(readDefault(moved.document)).toBe("../site/images/none.png");
    expect(JSON.parse(writeJson(moved.document)).note).toBe("images/cup.png"); // a plain text
    expect(moved.changedCount).toBe(2);
});

test("leaves the document as it is when no path changes", () => {
    const { document } = readDishes();
    expect(moveFilePaths(document, FOLDER, "d:\\SITE")).toEqual({ document, changedCount: 0 });
    const plain = buildDocument(readJson('{ "image": "images/cup.png" }'));
    expect(moveFilePaths(plain, FOLDER, "D:\\copy").document).toBe(plain);
});

function readDishes(): { document: JastriDocument; id: number } {
    const document = buildDocument(readJson(`{ "dishes": ${DISHES}, "note": "images/cup.png" }`));
    const [dishes] = findEntryValues(document.root);
    const [image] = findEntryValues(findEntryValues(dishes)[0]);
    return { document: changeSettings(document, image.id, { textType: "filePath" }), id: image.id };
}

// templates start blank, so the default is put in by hand
function makeDishTemplate() {
    const { document } = readDishes();
    const [dishes] = findEntryValues(document.root);
    const made = makeTemplate(document, findEntryValues(dishes)[0].id, "Dish");
    const [blank] = made.schema.templates;
    const value = readJson('{ "image": "images/none.png" }').root;
    if (value.kind !== "object") {
        throw new Error("Default must be an object.");
    }
    const template = { ...blank, value };
    return {
        document: { ...made, schema: { ...made.schema, templates: [template] } },
        template,
        pathOnPage: value.fields[0].value,
    };
}

function readImages(document: JastriDocument): readonly string[] {
    return JSON.parse(writeJson(document)).dishes.map(({ image }: { image: string }) => image);
}

function readDefault(document: JastriDocument): string | undefined {
    const [value] = findEntryValues(document.schema.templates[0].value);
    return value.kind === "text" ? value.text : undefined;
}

function findEntryValues(value: JsonValue): readonly JsonValue[] {
    switch (value.kind) {
        case "object":
            return value.fields.map((field) => field.value);
        case "list":
            return value.items.map((item) => item.value);
        default:
            return [];
    }
}
