import { expect, test } from "vitest";
import { JsonError } from "./json";
import { SchemaError, isEmptySchema, readSchema, writeSchema } from "./schema";
import { EMPTY_SHAPE, EVERY_ITEM, TEXT_TYPES, findShape, replaceShape } from "./shape";
import type { ItemKind, Shape } from "./shape";

const VERSION_LINE = '  "$schema": "https://json-schema.org/draft/2020-12/schema"';

const MENU_SCHEMA = `{
${VERSION_LINE},
  "properties": {
    "opened": {
      "x-input": "date-time"
    },
    "theme": {
      "properties": {
        "accent": {
          "x-input": "color"
        }
      }
    }
  }
}
`;

test("reads back a lock, and writes none for a file without one", () => {
    const text = `{\n${VERSION_LINE},\n  "x-locked": true\n}\n`;
    const schema = readSchema(text);
    expect(schema.isLocked).toBe(true);
    expect(writeSchema(schema)).toBe(text);
    expect(isEmptySchema({ ...schema, itemShapes: new Map() })).toBe(false);
    expect(writeSchema({ ...schema, isLocked: false })).not.toContain("x-locked");
});

test("keeps a lock that it does not know, until the file is locked", () => {
    const schema = readSchema('{ "x-locked": "keys" }');
    expect(schema.isLocked).toBe(false);
    expect(writeSchema(schema)).toContain('"x-locked": "keys"');
    expect(writeSchema({ ...schema, isLocked: true }).match(/x-locked.*/g)).toEqual(['x-locked": true']);
});

test("reads the text type of a field at any depth", () => {
    const shape = readRootShape(MENU_SCHEMA);
    expect(findShape(shape, ["opened"])?.textType).toBe("dateTime");
    expect(findShape(shape, ["theme", "accent"])?.textType).toBe("color");
});

test("writes the text type of a field at any depth", () => {
    const opened = replaceShape(EMPTY_SHAPE, ["opened"], { textType: "dateTime" });
    expect(writeRootShape(replaceShape(opened, ["theme", "accent"], { textType: "color" }))).toBe(MENU_SCHEMA);
});

test.each(TEXT_TYPES)("reads back a root that is %s", (textType) => {
    expect(readRootShape(writeRootShape({ textType })).textType).toBe(textType);
});

test("writes an ID as the format that other tools know", () => {
    const text = writeRootShape({ textType: "identifier" });
    expect(text).toBe(`{\n${VERSION_LINE},\n  "format": "uuid"\n}\n`);
});

test.each<[Shape, string]>([
    [{ identifierFormat: "uuidV7" }, '"format": "uuid",\n  "x-id-format": "uuid-v7"'],
    [{ isCompact: true }, '"x-id-format": "uuid-v4",\n  "x-hyphens": false'],
    [{ identifierFormat: "uuidV7", isCompact: true }, '"x-id-format": "uuid-v7",\n  "x-hyphens": false'],
    [{ identifierFormat: "ulid" }, '"x-id-format": "ulid"'],
    [{ identifierFormat: "nanoId" }, '"x-id-format": "nano-id"'],
])("reads back an ID with the style %j", (style, keywords) => {
    const shape: Shape = { ...style, textType: "identifier" };
    const text = writeRootShape(shape);
    expect(text).toBe(`{\n${VERSION_LINE},\n  ${keywords}\n}\n`);
    expect(readRootShape(text)).toMatchObject(shape);
});

test("keeps a format of an ID that it does not know, and takes a UUID v4 with hyphens as the default", () => {
    const newer = readRootShape('{ "x-id-format": "uuid-v9" }');
    expect(newer.textType).toBeUndefined();
    expect(writeRootShape(newer)).toContain('"x-id-format": "uuid-v9"');
    const uuid = readRootShape('{ "x-id-format": "uuid-v4", "x-hyphens": true }');
    expect([uuid.textType, uuid.identifierFormat, uuid.isCompact]).toEqual(["identifier", undefined, undefined]);
});

test("writes a URL as an input, and keeps the wider format of other tools", () => {
    expect(writeRootShape({ textType: "url" })).toBe(`{\n${VERSION_LINE},\n  "x-input": "url"\n}\n`);
    const uri = readRootShape('{ "format": "uri" }'); // takes mailto: and urn: too
    expect(uri.textType).toBeUndefined();
    expect(writeRootShape(uri)).toContain('"format": "uri"');
});

test("reads back the style of a file path, and keeps one that it does not know", () => {
    const shape: Shape = { textType: "filePath", isFullPath: true };
    const text = writeRootShape(shape);
    expect(text).toBe(`{\n${VERSION_LINE},\n  "x-input": "file-path",\n  "x-path-style": "full"\n}\n`);
    expect(readRootShape(text)).toMatchObject(shape);
    expect(writeRootShape({ textType: "filePath" })).not.toContain("x-path-style");
    const newer = readRootShape('{ "x-input": "file-path", "x-path-style": "home" }');
    expect(newer.isFullPath).toBeUndefined();
    expect(writeRootShape(newer)).toContain('"x-path-style": "home"');
});

test("keeps any other format, and a UUID with an input of its own", () => {
    const email = readRootShape('{ "format": "email" }');
    expect(email.textType).toBeUndefined();
    expect(writeRootShape(email)).toContain('"format": "email"');
    expect(readRootShape('{ "format": "uuid", "x-input": "multiline" }').textType).toBe("multiline");
    const rating = readRootShape('{ "format": "uuid", "x-input": "rating" }');
    expect(rating.textType).toBeUndefined();
    expect(writeRootShape(rating)).toContain('"format": "uuid"');
});

test("replaces a format and an input that it does not know once the user picks an ID", () => {
    const shape = readRootShape('{ "format": "email", "x-input": "rating" }');
    const text = writeRootShape({ ...shape, textType: "identifier" });
    expect(text).toBe(`{\n${VERSION_LINE},\n  "format": "uuid"\n}\n`);
    expect(readRootShape(text).textType).toBe("identifier");
});

test("reads back keys that need escapes or have a meaning in JavaScript", () => {
    const keys = ['a "quoted" key', "__proto__", "", "10", "2"];
    let shape = EMPTY_SHAPE;
    for (const key of keys) {
        shape = replaceShape(shape, [key], { textType: "color" });
    }
    expect([...(readRootShape(writeRootShape(shape)).fields?.keys() ?? [])]).toEqual(keys);
});

test("tells a field named like a keyword from the keyword", () => {
    const shape = replaceShape(EMPTY_SHAPE, ["properties", "x-input"], { textType: "multiline" });
    expect(findShape(readRootShape(writeRootShape(shape)), ["properties", "x-input"])?.textType).toBe("multiline");
});

test("writes only the version for a shape without settings", () => {
    expect(writeRootShape(EMPTY_SHAPE)).toBe(`{\n${VERSION_LINE}\n}\n`);
    expect(writeRootShape({ fields: new Map() })).toBe(`{\n${VERSION_LINE}\n}\n`);
});

test("reads no shape for a field without settings", () => {
    expect(readRootShape('{ "properties": { "a": {}, "b": { "properties": { "c": {} } } } }').fields).toEqual(
        new Map(),
    );
});

test("keeps keywords it does not use, with their exact numbers", () => {
    const text = `{
${VERSION_LINE},
  "title": "Menu",
  "$defs": {
    "dish": {
      "properties": {
        "day": {
          "x-input": "date-time"
        }
      }
    }
  },
  "properties": {
    "price": {
      "enum": [1.0, 2.50],
      "multipleOf": 0.50
    },
    "opened": {
      "title": "Opened on",
      "x-input": "date-time"
    }
  }
}
`;
    expect(writeRootShape(readRootShape(text))).toBe(text);
});

test("keeps another version of JSON Schema", () => {
    const text = '{\n  "$schema": "http://json-schema.org/draft-07/schema#"\n}\n';
    expect(writeRootShape(readRootShape(text))).toBe(text);
});

test("writes the same layout whatever the layout was", () => {
    const text = '{"x-input": /* why */ "color",\r\n\t"title": "Accent"}';
    expect(writeRootShape(readRootShape(text))).toBe(
        `{\n${VERSION_LINE},\n  "title": "Accent",\n  "x-input": "color"\n}\n`,
    );
});

test("keeps a text type it does not know until another one is set", () => {
    const shape = readRootShape('{ "x-input": "rating" }');
    expect(shape.textType).toBeUndefined();
    expect(writeRootShape(shape)).toContain('"x-input": "rating"');

    const text = writeRootShape({ ...shape, textType: "color" });
    expect(text).toContain('"x-input": "color"');
    expect(text).not.toContain("rating");
});

test("reads and writes the limits of a number as they are written", () => {
    const text = `{
${VERSION_LINE},
  "properties": {
    "price": {
      "minimum": 1.0,
      "maximum": 2e3
    }
  }
}
`;
    const shape = readRootShape(text);
    expect(findShape(shape, ["price"])).toMatchObject({ minimum: "1.0", maximum: "2e3" });
    expect(writeRootShape(shape)).toBe(text);
});

test("reads and writes the options of a choice", () => {
    const text = `{
${VERSION_LINE},
  "enum": [
    "light",
    "dark"
  ],
  "x-input": "choice"
}
`;
    expect(readRootShape(text)).toMatchObject({ textType: "choice", options: ["light", "dark"] });
    expect(writeRootShape(readRootShape(text))).toBe(text);
});

test("takes options from another tool for a choice, unless something else is set", () => {
    expect(readRootShape('{ "enum": ["light"] }').textType).toBe("choice");
    expect(readRootShape('{ "enum": ["light"], "x-input": "color" }').textType).toBe("color");
    expect(readRootShape('{ "enum": ["light"], "x-input": "rating" }').textType).toBeUndefined();
});

test.each(['["light", 1]', "[]", '["two\\nlines"]', '"light"'])(
    "keeps options it cannot show, such as %s",
    (options) => {
        const shape = readRootShape(`{ "enum": ${options} }`);
        expect(shape.options).toBeUndefined();
        expect(shape.otherKeywords).toHaveLength(1);
    },
);

test("reads and writes the limit to integers", () => {
    const text = `{\n${VERSION_LINE},\n  "multipleOf": 1\n}\n`;
    expect(readRootShape(text).isInteger).toBe(true);
    expect(writeRootShape(readRootShape(text))).toBe(text);
    expect(writeRootShape({ isInteger: undefined })).not.toContain("multipleOf");
});

test("reads and writes a slider with its step", () => {
    const text = `{
${VERSION_LINE},
  "properties": {
    "volume": {
      "minimum": 0,
      "maximum": 1,
      "x-input": "slider",
      "x-step": 0.10
    }
  }
}
`;
    const shape = readRootShape(text);
    expect(findShape(shape, ["volume"])).toMatchObject({ isSlider: true, step: "0.10", textType: undefined });
    expect(writeRootShape(shape)).toBe(text);
    expect(writeRootShape(replaceShape(shape, ["volume"], { isSlider: undefined }))).toBe(`{\n${VERSION_LINE}\n}\n`);
});

test("keeps a limit that is not a number until another one is set", () => {
    const shape = readRootShape('{ "minimum": "low" }');
    expect(shape.minimum).toBeUndefined();
    expect(writeRootShape(shape)).toContain('"minimum": "low"');
    expect(writeRootShape({ ...shape, minimum: "0" })).toBe(`{\n${VERSION_LINE},\n  "minimum": 0\n}\n`);
});

test("refuses text that is not JSON", () => {
    expect(() => readRootShape("{")).toThrow(JsonError);
});

test.each([
    ["[]", "Schema must be an object."],
    ['{ "properties": [] }', '"properties" must be an object.'],
    ['{ "properties": { "a": false } }', 'Schema of "a" must be an object.'],
])("refuses %s, which is not a schema it can keep", (text, message) => {
    expect(() => readRootShape(text)).toThrow(new SchemaError(message));
});

// ============ templates ============

const MENU_TEMPLATES = `{
${VERSION_LINE},
  "$defs": {
    "Main dish": {
      "title": "Dish",
      "default": {
        "name": "",
        "price": 0
      },
      "description": "Kept",
      "properties": {
        "price": {
          "maximum": 50
        }
      }
    }
  },
  "properties": {
    "dishes": {
      "items": {
        "$ref": "#/$defs/Main%20dish"
      }
    }
  }
}
`;

test("reads and writes a template and the list that follows it", () => {
    const { rootShape, templates } = readSchema(MENU_TEMPLATES);
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({ key: "Main dish", name: "Dish", value: { kind: "object" } });
    expect(findShape(templates[0].shape, ["price"])?.maximum).toBe("50");
    expect(findShape(rootShape, ["dishes"])?.itemTemplateKey).toBe("Main dish");
    expect(writeSchema({ rootShape, templates, items: [], isLocked: false })).toBe(MENU_TEMPLATES);
});

test.each(["Dish", "a/b~c", "50% off", "Caf\u00e9 #1", "~1", "$defs", ""])(
    "reads back a reference to a template with the key %j",
    (itemTemplateKey) => {
        expect(readRootShape(writeRootShape({ itemTemplateKey })).itemTemplateKey).toBe(itemTemplateKey);
    },
);

test("reads and writes the link of a field to a template, but not one of the root or of a template", () => {
    const text = '{ "$ref": "#/$defs/Dish", "$defs": { "Dish": { "default": {}, "$ref": "#/$defs/Dish" } } }';
    const { rootShape, templates } = readSchema(text);
    expect([rootShape.templateKey, templates[0].shape.templateKey]).toEqual([undefined, undefined]);
    expect(writeSchema({ rootShape, templates, items: [], isLocked: false }).match(/"\$ref"/g)).toHaveLength(2);

    const special = readRootShape('{ "properties": { "special": { "title": "Today", "$ref": "#/$defs/Dish" } } }');
    expect(special.fields?.get("special")?.templateKey).toBe("Dish");
    expect(writeRootShape(special).replace(/\s/g, "")).toContain('"special":{"$ref":"#/$defs/Dish","title":"Today"}');
});

test("keeps the definitions of another tool beside its own templates", () => {
    const text = `{
${VERSION_LINE},
  "$defs": {
    "id": {
      "type": "string"
    },
    "open": true,
    "Dish": {
      "title": "Dish",
      "default": {}
    }
  },
  "title": "Menu"
}
`;
    const schema = readSchema(text);
    expect(schema.templates.map(({ key }) => key)).toEqual(["Dish"]);
    expect(writeSchema(schema)).toBe(text);
    expect(writeSchema({ ...schema, templates: [] })).not.toContain("Dish");
});

test.each([
    '{ "type": "integer" }',
    '{ "type": ["string", "number"] }',
    '{ "$ref": "#/$defs/Dish", "title": "Course" }',
    '{ "$ref": "#/$defs/Dish/properties/size" }',
    '{ "$ref": "other.json" }',
    '{ "$ref": "#/$defs/50%" }',
    "false",
])("keeps an item type it does not know, such as %s", (items) => {
    const shape = readRootShape(`{ "items": ${items} }`);
    expect(shape.itemTemplateKey).toBeUndefined();
    expect(writeRootShape(shape).replace(/\s/g, "")).toContain(`"items":${items.replace(/\s/g, "")}`);
});

test.each<[ItemKind, string]>([
    ["mixed", "true"],
    ["text", '{"type":["string","null"]}'],
    ["number", '{"type":["number","null"]}'],
    ["boolean", '{"type":["boolean","null"]}'],
    ["object", '{"type":["object","null"]}'],
    ["list", '{"type":["array","null"]}'],
])("reads and writes the item kind %s", (itemKind, items) => {
    const text = writeRootShape({ itemKind });
    expect(text.replace(/\s/g, "")).toContain(`"items":${items}`);
    expect(readRootShape(text)).toMatchObject({ itemKind, items: undefined });
});

test("reads a kind without null, as another tool writes it", () => {
    expect(readRootShape('{ "items": { "type": "string" } }').itemKind).toBe("text");
});

test("writes the item kind beside the settings of the items", () => {
    const shape: Shape = { itemKind: "number", items: { minimum: "0" } };
    expect(readRootShape(writeRootShape(shape))).toMatchObject({ itemKind: "number", items: { minimum: "0" } });
});

test("reads and writes the settings that the items of a list share, at any depth", () => {
    const text = `{
${VERSION_LINE},
  "properties": {
    "events": {
      "items": {
        "properties": {
          "days": {
            "items": {
              "x-input": "date-time"
            }
          }
        }
      }
    }
  }
}
`;
    const shape = readRootShape(text);
    expect(findShape(shape, ["events", EVERY_ITEM, "days", EVERY_ITEM])?.textType).toBe("dateTime");
    expect(writeRootShape(shape)).toBe(text);
});

test("reads no shape for items without settings", () => {
    expect(readRootShape('{ "properties": { "a": { "items": {} } } }').fields).toEqual(new Map());
});

test("is empty only without templates and settings", () => {
    expect(isEmptyText("{}")).toBe(true);
    expect(isEmptyText('{ "$defs": { "Dish": { "default": [] } } }')).toBe(false);
    expect(isEmptyText('{ "maximum": 5 }')).toBe(false);
    expect(isEmptyText('{ "properties": { "a": { "items": { "minimum": 0 } } } }')).toBe(false);
});

test("is empty with item kinds alone, which are not worth a sidecar", () => {
    const text = '{ "properties": { "a": { "items": { "type": "string" } }, "b": { "items": { "items": true } } } }';
    expect(isEmptyText(text)).toBe(true);
});

function readRootShape(text: string): Shape {
    return readSchema(text).rootShape;
}

function writeRootShape(rootShape: Shape): string {
    return writeSchema({ rootShape, templates: [], items: [], isLocked: false });
}

function isEmptyText(text: string): boolean {
    return isEmptySchema({ ...readSchema(text), itemShapes: new Map() });
}

test("keeps the title that another tool gave a field, also beside its link to a template", () => {
    const text = `{
  "$defs": {
    "Dish": {
      "title": "Dish",
      "default": {
        "name": ""
      }
    }
  },
${VERSION_LINE},
  "properties": {
    "special": {
      "$ref": "#/$defs/Dish",
      "title": "Special of the day"
    }
  }
}
`;
    const schema = readSchema(text);
    expect(schema.rootShape.fields?.get("special")?.templateKey).toBe("Dish");
    expect(schema.templates[0].name).toBe("Dish");
    expect(writeSchema(readSchema(writeSchema(schema)))).toBe(writeSchema(schema));
    expect(writeSchema(schema)).toContain('"$ref": "#/$defs/Dish",\n      "title": "Special of the day"');
});

test("reads and writes the description of a field", () => {
    const shape = readRootShape('{ "properties": { "a": { "description": "With tax" } } }');
    expect(shape.fields?.get("a")?.description).toBe("With tax");
    expect(writeRootShape(shape)).toContain('"description": "With tax"');
});

test.each(['""', '" "', "5"])("keeps a description it cannot show: %s", (description) => {
    const shape = readRootShape(`{ "properties": { "a": { "description": ${description} } } }`);
    expect(shape.fields?.get("a")?.description).toBeUndefined();
    expect(writeRootShape(shape)).toContain(`"description": ${description}`);
});

test("keeps the description of a template that another tool wrote", () => {
    const text =
        '{ "$defs": { "Dish": { "title": "Dish", "description": "On the menu", "default": { "name": "" } } } }';
    expect(writeSchema(readSchema(text))).toContain('"description": "On the menu"');
});

test("reads required fields, also those without a schema of their own", () => {
    const shape = readRootShape('{ "required": ["name", "price"], "properties": { "price": { "minimum": 1 } } }');
    expect(shape.fields?.get("name")).toEqual({ isRequired: true });
    expect(shape.fields?.get("price")).toMatchObject({ isRequired: true, minimum: "1" });
    expect(shape.otherKeywords).toEqual([]);
});

test("reads and writes a unique field", () => {
    const shape = readRootShape('{ "properties": { "code": { "x-unique": true }, "name": { "x-unique": false } } }');
    expect(shape.fields?.get("code")).toMatchObject({ isUnique: true, otherKeywords: [] });
    expect(shape.fields?.get("name")?.isUnique).toBeUndefined();
    const written: Shape = { fields: new Map([["code", { isUnique: true }]]) };
    expect(writeRootShape(written)).toContain('"code": {\n      "x-unique": true\n    }');
});

test("writes required fields as a list of their object", () => {
    const shape: Shape = { fields: new Map([["name", { isRequired: true }]]) };
    expect(writeRootShape(shape)).toBe(`{\n${VERSION_LINE},\n  "required": [\n    "name"\n  ]\n}\n`);
});

test.each(['["name", 5]', "[]", "true"])("keeps a required keyword it cannot read: %s", (value) => {
    const shape = readRootShape(`{ "required": ${value} }`);
    expect(shape.fields).toBeUndefined();
    expect(shape.otherKeywords?.map(({ key }) => key)).toEqual(["required"]);
});

test("keeps the formula of a field, and a keyword that is no formula", () => {
    const text = '{ "properties": { "total": { "x-formula": "\\"unit-price\\" * 2" }, "tax": { "x-formula": 5 } } }';
    const schema = readSchema(text);
    expect(findShape(schema.rootShape, ["total"])?.formula).toBe('"unit-price" * 2');
    expect(findShape(schema.rootShape, ["tax"])?.formula).toBeUndefined();
    expect(readSchema(writeSchema(schema)).rootShape.fields?.get("total")?.formula).toBe('"unit-price" * 2');
    expect(writeSchema(schema)).toContain('"x-formula": 5');
});
