import { readJson, writeJson } from "./json";
import { TEXT_TYPES, isEmptyShape } from "./shape";
import type { Shape, TextType } from "./shape";
import { buildId, copyValue } from "./value";
import type { Field, GroupValue, JsonValue, NumberValue, TextValue } from "./value";

// JSON Schema 2020-12, https://json-schema.org/draft/2020-12/json-schema-core
const SCHEMA_VERSION = "https://json-schema.org/draft/2020-12/schema";

// other tools ignore a keyword they do not know
const TEXT_TYPE_KEYWORD = "x-input";

const TEXT_TYPE_NAMES: Readonly<Record<TextType, string>> = {
    multiline: "multiline",
    dateTime: "date-time",
    color: "color",
};

/** JSON that is not a schema file, with the part to fix in the message. */
export class SchemaError extends Error {}

/**
 * Settings held by a schema file.
 *
 * @param text - Whole text of the schema file, without a byte order mark.
 * @returns Shape of the root. It holds no empty shapes.
 * @throws JsonError for text that is not JSON.
 * @throws SchemaError for JSON that is not a schema.
 */
export function readSchema(text: string): Shape {
    const shape = readShape(readJson(text).root, "Schema");
    const otherKeywords = shape.otherKeywords?.filter((keyword) => !isSchemaVersion(keyword));
    return { ...shape, otherKeywords };
}

/**
 * Text of a schema file. The same settings always give the same text.
 *
 * @param rootShape - Shape of the root.
 * @returns Whole text of the schema file, without a byte order mark.
 */
export function writeSchema(rootShape: Shape): string {
    const keywords = [...buildSchema(rootShape).fields];
    if (!keywords.some(({ key }) => key === "$schema")) {
        keywords.unshift({ key: "$schema", value: buildText(SCHEMA_VERSION) });
    }
    return writeJson({ before: "", root: buildGroup(keywords), after: "\n", indentation: "  ", lineEnding: "\n" });
}

// ==========================
// reader
// ==========================

function readShape(schema: JsonValue, subject: string): Shape {
    let textType: TextType | undefined;
    let minimum: string | undefined;
    let maximum: string | undefined;
    let fields: ReadonlyMap<string, Shape> | undefined;
    const otherKeywords: Field[] = [];

    for (const { key, value } of readFields(schema, subject)) {
        const numberText = value.kind === "number" ? value.text : undefined;
        switch (key) {
            case "properties":
                fields = readFieldShapes(value);
                break;
            case TEXT_TYPE_KEYWORD:
                textType = findTextType(value);
                if (textType === undefined) {
                    otherKeywords.push({ key, value: copyValue(value) }); // from a newer version of Jastri
                }
                break;
            case "minimum":
                minimum = numberText;
                if (minimum === undefined) {
                    otherKeywords.push({ key, value: copyValue(value) });
                }
                break;
            case "maximum":
                maximum = numberText;
                if (maximum === undefined) {
                    otherKeywords.push({ key, value: copyValue(value) });
                }
                break;
            default:
                otherKeywords.push({ key, value: copyValue(value) });
        }
    }
    return { textType, minimum, maximum, fields, otherKeywords };
}

function readFieldShapes(properties: JsonValue): ReadonlyMap<string, Shape> {
    const shapes = new Map<string, Shape>();
    for (const { key, value } of readFields(properties, '"properties"')) {
        const shape = readShape(value, `Schema of ${JSON.stringify(key)}`);
        if (!isEmptyShape(shape)) {
            shapes.set(key, shape);
        }
    }
    return shapes;
}

function readFields(value: JsonValue, subject: string): readonly Field[] {
    if (value.kind !== "group") {
        throw new SchemaError(`${subject} must be a group.`);
    }
    return value.fields;
}

function findTextType(value: JsonValue): TextType | undefined {
    if (value.kind !== "text") {
        return undefined;
    }
    return TEXT_TYPES.find((textType) => TEXT_TYPE_NAMES[textType] === value.text);
}

function isSchemaVersion({ key, value }: Field): boolean {
    return key === "$schema" && value.kind === "text" && value.text === SCHEMA_VERSION;
}

// ==========================
// writer
// ==========================

function buildSchema({ textType, minimum, maximum, fields, otherKeywords = [] }: Shape): GroupValue {
    const settings: Field[] = [];
    if (minimum !== undefined) {
        settings.push({ key: "minimum", value: buildNumber(minimum) });
    }
    if (maximum !== undefined) {
        settings.push({ key: "maximum", value: buildNumber(maximum) });
    }
    if (textType !== undefined) {
        settings.push({ key: TEXT_TYPE_KEYWORD, value: buildText(TEXT_TYPE_NAMES[textType]) });
    }
    // a setting replaces a keyword that Jastri could not read, such as one from a newer version
    const keptKeywords = otherKeywords.filter((keyword) => !settings.some(({ key }) => key === keyword.key));
    const keywords = [...keptKeywords, ...settings];
    if (fields !== undefined && fields.size > 0) {
        const properties = Array.from(fields, ([key, shape]) => ({ key, value: buildSchema(shape) }));
        keywords.push({ key: "properties", value: buildGroup(properties) });
    }
    return buildGroup(keywords);
}

function buildGroup(fields: readonly Field[]): GroupValue {
    return { kind: "group", id: buildId(), fields };
}

function buildNumber(text: string): NumberValue {
    return { kind: "number", id: buildId(), text };
}

function buildText(text: string): TextValue {
    return { kind: "text", id: buildId(), text };
}
