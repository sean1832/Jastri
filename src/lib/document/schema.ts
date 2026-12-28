import { readJson, writeJson } from "./json";
import { TEXT_TYPES, isEmptyShape } from "./shape";
import type { Shape, TextType } from "./shape";
import { buildId, copyValue } from "./value";
import type { Field, GroupValue, JsonValue, ListValue, NumberValue, TextValue } from "./value";

// JSON Schema 2020-12, https://json-schema.org/draft/2020-12/json-schema-core
const SCHEMA_VERSION = "https://json-schema.org/draft/2020-12/schema";

// other tools ignore a keyword they do not know
const INPUT_KEYWORD = "x-input";
const STEP_KEYWORD = "x-step";

const SLIDER_NAME = "slider";

const TEXT_TYPE_NAMES: Readonly<Record<TextType, string>> = {
    multiline: "multiline",
    dateTime: "date-time",
    color: "color",
    choice: "choice",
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
    let options: readonly string[] | undefined;
    let minimum: string | undefined;
    let maximum: string | undefined;
    let isInteger: boolean | undefined;
    let step: string | undefined;
    let isSlider: boolean | undefined;
    let fields: ReadonlyMap<string, Shape> | undefined;
    const otherKeywords: Field[] = [];

    for (const { key, value } of readFields(schema, subject)) {
        const numberText = value.kind === "number" ? value.text : undefined;
        let isRead = true; // false for a value that Jastri does not know, such as one from a newer version
        switch (key) {
            case "properties":
                fields = readFieldShapes(value);
                break;
            case INPUT_KEYWORD:
                textType = findTextType(value);
                isSlider = value.kind === "text" && value.text === SLIDER_NAME ? true : undefined;
                isRead = textType !== undefined || isSlider !== undefined;
                break;
            case "enum":
                options = findOptions(value);
                isRead = options !== undefined;
                break;
            case "minimum":
                minimum = numberText;
                isRead = minimum !== undefined;
                break;
            case "maximum":
                maximum = numberText;
                isRead = maximum !== undefined;
                break;
            case "multipleOf":
                isInteger = Number(numberText) === 1 ? true : undefined; // a multiple of 1 is an integer
                isRead = isInteger !== undefined;
                break;
            case STEP_KEYWORD:
                step = numberText;
                isRead = step !== undefined;
                break;
            default:
                isRead = false;
        }
        if (!isRead) {
            otherKeywords.push({ key, value: copyValue(value) });
        }
    }
    // from another tool, which knows no "x-input"
    const hasInput = isSlider === true || otherKeywords.some(({ key }) => key === INPUT_KEYWORD);
    if (options !== undefined && textType === undefined && !hasInput) {
        textType = "choice";
    }
    return { textType, options, minimum, maximum, isInteger, isSlider, step, fields, otherKeywords };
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

// undefined for a list that Jastri cannot show, the settings form holds one option per line
function findOptions(value: JsonValue): readonly string[] | undefined {
    if (value.kind !== "list" || value.items.length === 0) {
        return undefined;
    }
    const options: string[] = [];
    for (const { value: option } of value.items) {
        if (option.kind !== "text" || /[\r\n]/.test(option.text)) {
            return undefined;
        }
        options.push(option.text);
    }
    return options;
}

function isSchemaVersion({ key, value }: Field): boolean {
    return key === "$schema" && value.kind === "text" && value.text === SCHEMA_VERSION;
}

// ==========================
// writer
// ==========================

function buildSchema({ fields, otherKeywords = [], ...shape }: Shape): GroupValue {
    const { textType, options, minimum, maximum, isInteger, isSlider, step } = shape;
    const settings: Field[] = [];
    if (options !== undefined) {
        settings.push({ key: "enum", value: buildTextList(options) });
    }
    if (minimum !== undefined) {
        settings.push({ key: "minimum", value: buildNumber(minimum) });
    }
    if (maximum !== undefined) {
        settings.push({ key: "maximum", value: buildNumber(maximum) });
    }
    if (isInteger) {
        settings.push({ key: "multipleOf", value: buildNumber("1") });
    }
    if (textType !== undefined) {
        settings.push({ key: INPUT_KEYWORD, value: buildText(TEXT_TYPE_NAMES[textType]) });
    }
    if (textType === undefined && isSlider) {
        settings.push({ key: INPUT_KEYWORD, value: buildText(SLIDER_NAME) });
    }
    if (step !== undefined) {
        settings.push({ key: STEP_KEYWORD, value: buildNumber(step) });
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

function buildTextList(texts: readonly string[]): ListValue {
    const items = texts.map((text) => ({ value: buildText(text) }));
    return { kind: "list", id: buildId(), items };
}

function buildNumber(text: string): NumberValue {
    return { kind: "number", id: buildId(), text };
}

function buildText(text: string): TextValue {
    return { kind: "text", id: buildId(), text };
}
