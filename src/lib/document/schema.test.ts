import { expect, test } from "vitest";
import { JsonError } from "./json";
import { SchemaError, readSchema, writeSchema } from "./schema";
import { EMPTY_SHAPE, TEXT_TYPES, findShape, replaceShape } from "./shape";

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

test("reads the text type of a field at any depth", () => {
    const shape = readSchema(MENU_SCHEMA);
    expect(findShape(shape, ["opened"])?.textType).toBe("dateTime");
    expect(findShape(shape, ["theme", "accent"])?.textType).toBe("color");
});

test("writes the text type of a field at any depth", () => {
    const opened = replaceShape(EMPTY_SHAPE, ["opened"], { textType: "dateTime" });
    expect(writeSchema(replaceShape(opened, ["theme", "accent"], { textType: "color" }))).toBe(MENU_SCHEMA);
});

test.each(TEXT_TYPES)("reads back a root that is %s", (textType) => {
    expect(readSchema(writeSchema({ textType })).textType).toBe(textType);
});

test("reads back keys that need escapes or have a meaning in JavaScript", () => {
    const keys = ['a "quoted" key', "__proto__", "", "10", "2"];
    let shape = EMPTY_SHAPE;
    for (const key of keys) {
        shape = replaceShape(shape, [key], { textType: "color" });
    }
    expect([...(readSchema(writeSchema(shape)).fields?.keys() ?? [])]).toEqual(keys);
});

test("tells a field named like a keyword from the keyword", () => {
    const shape = replaceShape(EMPTY_SHAPE, ["properties", "x-input"], { textType: "multiline" });
    expect(findShape(readSchema(writeSchema(shape)), ["properties", "x-input"])?.textType).toBe("multiline");
});

test("writes only the version for a shape without settings", () => {
    expect(writeSchema(EMPTY_SHAPE)).toBe(`{\n${VERSION_LINE}\n}\n`);
    expect(writeSchema({ fields: new Map() })).toBe(`{\n${VERSION_LINE}\n}\n`);
});

test("reads no shape for a field without settings", () => {
    expect(readSchema('{ "properties": { "a": {}, "b": { "properties": { "c": {} } } } }').fields).toEqual(new Map());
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
    expect(writeSchema(readSchema(text))).toBe(text);
});

test("keeps another version of JSON Schema", () => {
    const text = '{\n  "$schema": "http://json-schema.org/draft-07/schema#"\n}\n';
    expect(writeSchema(readSchema(text))).toBe(text);
});

test("writes the same layout whatever the layout was", () => {
    const text = '{"x-input": /* why */ "color",\r\n\t"title": "Accent"}';
    expect(writeSchema(readSchema(text))).toBe(`{\n${VERSION_LINE},\n  "title": "Accent",\n  "x-input": "color"\n}\n`);
});

test("keeps a text type it does not know until another one is set", () => {
    const shape = readSchema('{ "x-input": "rating" }');
    expect(shape.textType).toBeUndefined();
    expect(writeSchema(shape)).toContain('"x-input": "rating"');

    const text = writeSchema({ ...shape, textType: "color" });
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
    const shape = readSchema(text);
    expect(findShape(shape, ["price"])).toMatchObject({ minimum: "1.0", maximum: "2e3" });
    expect(writeSchema(shape)).toBe(text);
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
    expect(readSchema(text)).toMatchObject({ textType: "choice", options: ["light", "dark"] });
    expect(writeSchema(readSchema(text))).toBe(text);
});

test("takes options from another tool for a choice, unless something else is set", () => {
    expect(readSchema('{ "enum": ["light"] }').textType).toBe("choice");
    expect(readSchema('{ "enum": ["light"], "x-input": "color" }').textType).toBe("color");
    expect(readSchema('{ "enum": ["light"], "x-input": "rating" }').textType).toBeUndefined();
});

test.each(['["light", 1]', "[]", '["two\\nlines"]', '"light"'])(
    "keeps options it cannot show, such as %s",
    (options) => {
        const shape = readSchema(`{ "enum": ${options} }`);
        expect(shape.options).toBeUndefined();
        expect(shape.otherKeywords).toHaveLength(1);
    },
);

test("reads and writes the limit to integers", () => {
    const text = `{\n${VERSION_LINE},\n  "multipleOf": 1\n}\n`;
    expect(readSchema(text).isInteger).toBe(true);
    expect(writeSchema(readSchema(text))).toBe(text);
    expect(writeSchema({ isInteger: undefined })).not.toContain("multipleOf");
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
    const shape = readSchema(text);
    expect(findShape(shape, ["volume"])).toMatchObject({ isSlider: true, step: "0.10", textType: undefined });
    expect(writeSchema(shape)).toBe(text);
    expect(writeSchema(replaceShape(shape, ["volume"], { isSlider: undefined }))).toBe(`{\n${VERSION_LINE}\n}\n`);
});

test("keeps a limit that is not a number until another one is set", () => {
    const shape = readSchema('{ "minimum": "low" }');
    expect(shape.minimum).toBeUndefined();
    expect(writeSchema(shape)).toContain('"minimum": "low"');
    expect(writeSchema({ ...shape, minimum: "0" })).toBe(`{\n${VERSION_LINE},\n  "minimum": 0\n}\n`);
});

test("refuses text that is not JSON", () => {
    expect(() => readSchema("{")).toThrow(JsonError);
});

test.each([
    ["[]", "Schema must be a group."],
    ['{ "properties": [] }', '"properties" must be a group.'],
    ['{ "properties": { "a": false } }', 'Schema of "a" must be a group.'],
])("refuses %s, which is not a schema it can keep", (text, message) => {
    expect(() => readSchema(text)).toThrow(new SchemaError(message));
});
