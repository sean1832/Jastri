import { IDENTIFIER_FORMATS, isUuidFormat } from "./identifier-text";
import type { IdentifierFormat } from "./identifier-text";
import { readJson, writeJson } from "./json";
import { escapePointerPart, unescapePointerPart } from "./json-pointer";
import { EMPTY_SHAPE, TEXT_TYPES, isEmptyShape } from "./shape";
import type { ItemKind, Shape, TextType } from "./shape";
import type { Template } from "./template";
import { buildId, copyValue } from "./value";
import type { Field, JsonValue, ListValue, NumberValue, ObjectValue, TextValue } from "./value";

// JSON Schema 2020-12, https://json-schema.org/draft/2020-12/json-schema-core
const SCHEMA_VERSION = "https://json-schema.org/draft/2020-12/schema";

const TEMPLATES_KEYWORD = "$defs";
const REFERENCE_KEYWORD = "$ref";
const REFERENCE_START = `#/${TEMPLATES_KEYWORD}/`;

// other tools ignore a keyword they do not know
const INPUT_KEYWORD = "x-input";
const STEP_KEYWORD = "x-step";
const FORMULA_KEYWORD = "x-formula";
const IDENTIFIER_KEYWORD = "x-id-format";
const HYPHENS_KEYWORD = "x-hyphens";
const PATH_STYLE_KEYWORD = "x-path-style";
const UNIQUE_KEYWORD = "x-unique";
const LOCK_KEYWORD = "x-locked";
const ITEMS_KEYWORD = "x-items";
const PATH_KEYWORD = "x-path";
const HASH_KEYWORD = "x-hash";

const SLIDER_NAME = "slider";
const FULL_PATH_NAME = "full";

// known to other tools, https://json-schema.org/draft/2020-12/json-schema-validation#name-resource-identifiers
const FORMAT_KEYWORD = "format";
const UUID_NAME = "uuid"; // with hyphens, of any version

const TEXT_TYPE_NAMES: Readonly<Record<Exclude<TextType, "identifier">, string>> = {
    multiline: "multiline",
    dateTime: "date-time",
    color: "color",
    url: "url",
    filePath: "file-path",
    choice: "choice",
};

const IDENTIFIER_FORMAT_NAMES: Readonly<Record<IdentifierFormat, string>> = {
    uuidV4: "uuid-v4",
    uuidV7: "uuid-v7",
    ulid: "ulid",
    nanoId: "nano-id",
};

const ITEM_KIND_TYPES: Readonly<Record<Exclude<ItemKind, "mixed">, string>> = {
    text: "string",
    number: "number",
    boolean: "boolean",
    object: "object",
    list: "array",
};

/** The templates and settings of one data file. */
export interface Schema {
    /** Settings of the root and of everything in it. */
    readonly rootShape: Shape;
    readonly templates: readonly Template[];
    /** Settings of the items of mixed lists, by the id of the item. An item without settings has none. */
    readonly itemShapes: ReadonlyMap<number, Shape>;
    /** Whether keys, types, settings, and templates are kept from changes. */
    readonly isLocked: boolean;
}

/** Schema of a file without templates and settings. */
export const EMPTY_SCHEMA: Schema = {
    rootShape: EMPTY_SHAPE,
    templates: [],
    itemShapes: new Map(),
    isLocked: false,
};

/** What a schema file holds. */
export interface SavedSchema extends Omit<Schema, "itemShapes"> {
    /** Settings of the items of mixed lists. */
    readonly items: readonly SavedItem[];
}

/** An item of a mixed list in a schema file. */
export interface SavedItem {
    /** JSON Pointer to the item. */
    readonly path: string;
    /** Hash of the item when it was saved. */
    readonly hash: string;
    readonly shape: Shape;
}

/** JSON that is not a schema file, with the part to fix in the message. */
export class SchemaError extends Error {}

/**
 * Whether a schema holds nothing worth a new sidecar.
 *
 * @param schema - Schema to look at.
 * @returns True without templates, settings, and a lock. Item kinds do not count, the items of a list mostly tell them.
 */
export function isEmptySchema({ rootShape, templates, itemShapes, isLocked }: Schema): boolean {
    const shapes = [rootShape, ...itemShapes.values()];
    return !isLocked && templates.length === 0 && shapes.every((shape) => isEmptyShape(dropItemKinds(shape)));
}

/**
 * Whether any field of the data or of a template has a formula.
 *
 * @param schema - Schema to look at.
 * @returns Whether there is one.
 */
export function hasFormulas({ rootShape, templates, itemShapes }: Schema): boolean {
    return [rootShape, ...templates.map(({ shape }) => shape), ...itemShapes.values()].some(holdsFormula);
}

function holdsFormula({ formula, fields, items }: Shape): boolean {
    return formula !== undefined || [...(fields?.values() ?? []), ...(items ? [items] : [])].some(holdsFormula);
}

function dropItemKinds(shape: Shape): Shape {
    const fields = new Map<string, Shape>();
    for (const [key, fieldShape] of shape.fields ?? []) {
        const dropped = dropItemKinds(fieldShape);
        if (!isEmptyShape(dropped)) {
            fields.set(key, dropped);
        }
    }
    return { ...shape, itemKind: undefined, items: shape.items && dropItemKinds(shape.items), fields };
}

/**
 * Key for a new template.
 *
 * @param schema - Schema that gets the template.
 * @param name - Name of the template.
 * @returns The name, with a number when the schema file has that key already.
 */
export function buildTemplateKey(
    { rootShape, templates }: Pick<Schema, "rootShape" | "templates">,
    name: string,
): string {
    const otherDefinitions = findDefinitions(rootShape.otherKeywords);
    const takenKeys = new Set([...templates, ...otherDefinitions].map(({ key }) => key));
    let key = name;
    for (let number = 2; takenKeys.has(key); number++) {
        key = `${name}_${number}`;
    }
    return key;
}

/**
 * Templates and settings held by a schema file.
 *
 * @param text - Whole text of the schema file, without a byte order mark.
 * @returns Schema. Its shapes hold no empty shapes.
 * @throws JsonError for text that is not JSON.
 * @throws SchemaError for JSON that is not a schema.
 */
export function readSchema(text: string): SavedSchema {
    const shape = keepReference(readShape(readJson(text).root, "Schema"));
    const templates: Template[] = [];
    const otherDefinitions: Field[] = [];
    for (const definition of findDefinitions(shape.otherKeywords)) {
        const template = readTemplate(definition);
        if (template === undefined) {
            otherDefinitions.push(definition);
            continue;
        }
        templates.push(template);
    }

    const otherKeywords: Field[] = [];
    let items: readonly SavedItem[] = [];
    let isLocked = false;
    for (const keyword of shape.otherKeywords ?? []) {
        if (isSchemaVersion(keyword)) {
            continue;
        }
        const savedItems = keyword.key === ITEMS_KEYWORD ? readSavedItems(keyword.value) : undefined;
        if (savedItems !== undefined) {
            items = savedItems;
            continue;
        }
        if (keyword.key === LOCK_KEYWORD && keyword.value.kind === "boolean") {
            isLocked = keyword.value.isTrue;
            continue;
        }
        if (keyword.key !== TEMPLATES_KEYWORD || templates.length === 0) {
            otherKeywords.push(keyword);
            continue;
        }
        if (otherDefinitions.length > 0) {
            otherKeywords.push({ key: TEMPLATES_KEYWORD, value: buildObject(otherDefinitions) });
        }
    }
    return { rootShape: { ...shape, otherKeywords }, templates, items, isLocked };
}

/**
 * Text of a schema file. The same templates and settings always give the same text.
 *
 * @param schema - Schema to write.
 * @returns Whole text of the schema file, without a byte order mark.
 */
export function writeSchema({ rootShape, templates, items, isLocked }: SavedSchema): string {
    let keywords = [...buildSchema(rootShape).fields];
    if (templates.length > 0) {
        const definitions = [
            ...findDefinitions(rootShape.otherKeywords),
            ...templates.map((template) => ({ key: template.key, value: buildTemplateSchema(template) })),
        ];
        keywords = keywords.filter(({ key }) => key !== TEMPLATES_KEYWORD);
        keywords.unshift({ key: TEMPLATES_KEYWORD, value: buildObject(definitions) });
    }
    if (items.length > 0) {
        const itemSchemas = items.map((item) => ({ value: buildSavedItemSchema(item) }));
        keywords = keywords.filter(({ key }) => key !== ITEMS_KEYWORD);
        keywords.push({ key: ITEMS_KEYWORD, value: { kind: "list", id: buildId(), items: itemSchemas } });
    }
    if (isLocked) {
        keywords = keywords.filter(({ key }) => key !== LOCK_KEYWORD);
        keywords.unshift({ key: LOCK_KEYWORD, value: { kind: "boolean", id: buildId(), isTrue: true } });
    }
    if (!keywords.some(({ key }) => key === "$schema")) {
        keywords.unshift({ key: "$schema", value: buildText(SCHEMA_VERSION) });
    }
    return writeJson({ before: "", root: buildObject(keywords), after: "\n", indentation: "  ", lineEnding: "\n" });
}

// ==========================
// reader
// ==========================

function readShape(schema: JsonValue, subject: string): Shape {
    let description: string | undefined;
    let textType: TextType | undefined;
    let identifierFormat: IdentifierFormat | undefined;
    let isCompact: boolean | undefined;
    let isFullPath: boolean | undefined;
    let options: readonly string[] | undefined;
    let minimum: string | undefined;
    let maximum: string | undefined;
    let isInteger: boolean | undefined;
    let step: string | undefined;
    let formula: string | undefined;
    let isSlider: boolean | undefined;
    let itemKind: ItemKind | undefined;
    let templateKey: string | undefined;
    let itemTemplateKey: string | undefined;
    let items: Shape | undefined;
    let fields: ReadonlyMap<string, Shape> | undefined;
    let requiredKeys: readonly string[] | undefined;
    let isUnique: boolean | undefined;
    const otherKeywords: Field[] = [];

    const keywords = readFields(schema, subject);
    const hasInput = keywords.some(({ key }) => key === INPUT_KEYWORD);
    for (const { key, value } of keywords) {
        const numberText = value.kind === "number" ? value.text : undefined;
        let isRead = true; // false for a value that Jastri does not know, such as one from a newer version
        switch (key) {
            case "properties":
                fields = readFieldShapes(value);
                break;
            case "required":
                requiredKeys = findRequiredKeys(value);
                isRead = requiredKeys !== undefined;
                break;
            case "description":
                description = findFilledText(value);
                isRead = description !== undefined;
                break;
            case UNIQUE_KEYWORD:
                isUnique = value.kind === "boolean" && value.isTrue ? true : undefined;
                isRead = isUnique !== undefined;
                break;
            case INPUT_KEYWORD:
                textType = findTextType(value);
                isSlider = value.kind === "text" && value.text === SLIDER_NAME ? true : undefined;
                isRead = textType !== undefined || isSlider !== undefined;
                break;
            case FORMAT_KEYWORD:
                isRead = !hasInput && value.kind === "text" && value.text === UUID_NAME;
                textType = isRead ? "identifier" : textType;
                break;
            case IDENTIFIER_KEYWORD:
                identifierFormat = hasInput ? undefined : findIdentifierFormat(value);
                isRead = identifierFormat !== undefined;
                textType = isRead ? "identifier" : textType;
                break;
            case HYPHENS_KEYWORD:
                isCompact = value.kind === "boolean" && !value.isTrue ? true : undefined;
                isRead = isCompact !== undefined;
                break;
            case PATH_STYLE_KEYWORD:
                isFullPath = value.kind === "text" && value.text === FULL_PATH_NAME ? true : undefined;
                isRead = isFullPath !== undefined;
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
            case FORMULA_KEYWORD:
                formula = findFilledText(value);
                isRead = formula !== undefined;
                break;
            case REFERENCE_KEYWORD:
                templateKey = readReference(value);
                isRead = templateKey !== undefined;
                break;
            case "items":
                itemTemplateKey = findTemplateKey(value);
                if (itemTemplateKey === undefined) {
                    itemKind = findItemKind(value);
                }
                if (itemTemplateKey === undefined && value.kind === "object") {
                    items = readItemShape(value, itemKind);
                }
                isRead = itemTemplateKey !== undefined || itemKind !== undefined || items !== undefined;
                break;
            default:
                isRead = false;
        }
        if (!isRead) {
            otherKeywords.push({ key, value: copyValue(value) });
        }
    }
    // from another tool, which knows no "x-input"
    if (options !== undefined && textType === undefined && !hasInput) {
        textType = "choice";
    }
    return {
        description,
        isUnique,
        textType,
        identifierFormat: identifierFormat === "uuidV4" ? undefined : identifierFormat, // the default
        isCompact,
        isFullPath,
        options,
        minimum,
        maximum,
        isInteger,
        isSlider,
        step,
        formula,
        templateKey,
        itemKind,
        itemTemplateKey,
        items: items !== undefined && isEmptyShape(items) ? undefined : items,
        fields: requiredKeys === undefined ? fields : addRequired(fields, requiredKeys),
        otherKeywords,
    };
}

// neither the root nor a template follows a template, so a reference there is from another tool
function keepReference({ templateKey, ...shape }: Shape): Shape {
    if (templateKey === undefined) {
        return shape;
    }
    const reference = { key: REFERENCE_KEYWORD, value: buildReferenceText(templateKey) };
    return { ...shape, otherKeywords: [...(shape.otherKeywords ?? []), reference] };
}

// the kind belongs to the list, not to its items
function readItemShape(itemSchema: ObjectValue, itemKind: ItemKind | undefined): Shape {
    const shape = readShape(itemSchema, "Schema of items");
    if (itemKind === undefined) {
        return shape;
    }
    return { ...shape, otherKeywords: shape.otherKeywords?.filter(({ key }) => key !== "type") };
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

// a field that is only required has no schema of its own
function addRequired(fields: ReadonlyMap<string, Shape> | undefined, keys: readonly string[]): Map<string, Shape> {
    const shapes = new Map(fields);
    for (const key of keys) {
        shapes.set(key, { ...shapes.get(key), isRequired: true });
    }
    return shapes;
}

// undefined for a definition of another tool. Only the default value tells the fields and types of an item
function readTemplate({ key, value: definition }: Field): Template | undefined {
    if (definition.kind !== "object") {
        return undefined;
    }
    const title = definition.fields.find((keyword) => keyword.key === "title")?.value;
    const value = definition.fields.find((keyword) => keyword.key === "default")?.value;
    if (value?.kind !== "object" && value?.kind !== "list") {
        return undefined;
    }
    const shape = keepReference(readShape(definition, `Schema of ${JSON.stringify(key)}`));
    const otherKeywords = shape.otherKeywords?.filter((keyword) => !["title", "default"].includes(keyword.key));
    return { key, name: title?.kind === "text" ? title.text : key, value, shape: { ...shape, otherKeywords } };
}

// undefined for a list that a newer version wrote in another way
function readSavedItems(value: JsonValue): readonly SavedItem[] | undefined {
    if (value.kind !== "list") {
        return undefined;
    }
    const items: SavedItem[] = [];
    for (const { value: itemSchema } of value.items) {
        if (itemSchema.kind !== "object") {
            return undefined;
        }
        const path = itemSchema.fields.find(({ key }) => key === PATH_KEYWORD)?.value;
        const hash = itemSchema.fields.find(({ key }) => key === HASH_KEYWORD)?.value;
        if (path?.kind !== "text" || hash?.kind !== "text") {
            return undefined;
        }
        const shape = readShape(itemSchema, `Schema of ${path.text}`);
        const otherKeywords = shape.otherKeywords?.filter(({ key }) => key !== PATH_KEYWORD && key !== HASH_KEYWORD);
        items.push({ path: path.text, hash: hash.text, shape: { ...shape, otherKeywords } });
    }
    return items;
}

// none when another tool wrote something else there
function findDefinitions(keywords: readonly Field[] = []): readonly Field[] {
    const definitions = keywords.find(({ key }) => key === TEMPLATES_KEYWORD)?.value;
    return definitions?.kind === "object" ? definitions.fields : [];
}

// undefined unless the schema of the items is a reference alone
function findTemplateKey(itemSchema: JsonValue): string | undefined {
    if (itemSchema.kind !== "object" || itemSchema.fields.length !== 1) {
        return undefined;
    }
    const [{ key, value }] = itemSchema.fields;
    return key === REFERENCE_KEYWORD ? readReference(value) : undefined;
}

// undefined for anything but a template of the same file
function readReference(value: JsonValue): string | undefined {
    if (value.kind !== "text" || !value.text.startsWith(REFERENCE_START)) {
        return undefined;
    }
    return readPointerPart(value.text.slice(REFERENCE_START.length));
}

// JSON Pointer in a URI fragment, https://datatracker.ietf.org/doc/html/rfc6901#section-6
function readPointerPart(encoded: string): string | undefined {
    let part: string;
    try {
        part = decodeURIComponent(encoded);
    } catch {
        return undefined; // a lone percent sign
    }
    if (part.includes("/")) {
        return undefined; // deeper than a definition
    }
    return unescapePointerPart(part);
}

function readFields(value: JsonValue, subject: string): readonly Field[] {
    if (value.kind !== "object") {
        throw new SchemaError(`${subject} must be an object.`);
    }
    return value.fields;
}

// undefined for a schema that does not tell, or that allows more than one kind and null
function findItemKind(itemSchema: JsonValue): ItemKind | undefined {
    if (itemSchema.kind === "boolean" && itemSchema.isTrue) {
        return "mixed"; // everything fits
    }
    if (itemSchema.kind !== "object") {
        return undefined;
    }
    const type = itemSchema.fields.find(({ key }) => key === "type")?.value;
    const names = type?.kind === "list" ? type.items.map(({ value }) => value) : [type];
    const kindNames = names.filter((name) => name?.kind !== "text" || name.text !== "null");
    const [name] = kindNames;
    if (kindNames.length !== 1 || name?.kind !== "text") {
        return undefined;
    }
    const kinds = Object.keys(ITEM_KIND_TYPES) as (keyof typeof ITEM_KIND_TYPES)[]; // Object.keys gives plain strings
    return kinds.find((kind) => ITEM_KIND_TYPES[kind] === name.text);
}

function findFilledText(value: JsonValue): string | undefined {
    return value.kind === "text" && value.text.trim() !== "" ? value.text : undefined;
}

// undefined for a list that names no field
function findRequiredKeys(value: JsonValue): readonly string[] | undefined {
    if (value.kind !== "list" || value.items.length === 0) {
        return undefined;
    }
    const keys: string[] = [];
    for (const { value: key } of value.items) {
        if (key.kind !== "text") {
            return undefined;
        }
        keys.push(key.text);
    }
    return keys;
}

function findTextType(value: JsonValue): TextType | undefined {
    if (value.kind !== "text") {
        return undefined;
    }
    return TEXT_TYPES.find((textType) => textType !== "identifier" && TEXT_TYPE_NAMES[textType] === value.text);
}

function findIdentifierFormat(value: JsonValue): IdentifierFormat | undefined {
    if (value.kind !== "text") {
        return undefined;
    }
    return IDENTIFIER_FORMATS.find((format) => IDENTIFIER_FORMAT_NAMES[format] === value.text);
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

function buildTemplateSchema({ name, value, shape }: Template): ObjectValue {
    const keywords = [
        { key: "title", value: buildText(name) },
        { key: "default", value },
    ];
    return buildObject([...keywords, ...buildSchema(shape).fields]);
}

function buildSavedItemSchema({ path, hash, shape }: SavedItem): ObjectValue {
    const keywords = [
        { key: PATH_KEYWORD, value: buildText(path) },
        { key: HASH_KEYWORD, value: buildText(hash) },
    ];
    return buildObject([...keywords, ...buildSchema(shape).fields]);
}

function buildSchema({ items, fields, otherKeywords = [], ...shape }: Shape): ObjectValue {
    const { textType, options, minimum, maximum, isInteger, isSlider, step, itemKind, itemTemplateKey } = shape;
    const { description, isUnique, templateKey, identifierFormat, isCompact, isFullPath, formula } = shape;
    const leadingKeywords: Field[] = [];
    const settings: Field[] = [];
    if (templateKey !== undefined) {
        leadingKeywords.push({ key: REFERENCE_KEYWORD, value: buildReferenceText(templateKey) });
    }
    if (description !== undefined) {
        leadingKeywords.push({ key: "description", value: buildText(description) });
    }
    if (isUnique) {
        settings.push({ key: UNIQUE_KEYWORD, value: { kind: "boolean", id: buildId(), isTrue: true } });
    }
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
    if (textType === "identifier" && isUuidFormat(identifierFormat) && !isCompact) {
        settings.push({ key: FORMAT_KEYWORD, value: buildText(UUID_NAME) });
    }
    if (textType === "identifier" && (identifierFormat !== undefined || isCompact)) {
        const name = IDENTIFIER_FORMAT_NAMES[identifierFormat ?? "uuidV4"];
        settings.push({ key: IDENTIFIER_KEYWORD, value: buildText(name) });
    }
    if (isCompact) {
        settings.push({ key: HYPHENS_KEYWORD, value: { kind: "boolean", id: buildId(), isTrue: false } });
    }
    if (textType !== undefined && textType !== "identifier") {
        settings.push({ key: INPUT_KEYWORD, value: buildText(TEXT_TYPE_NAMES[textType]) });
    }
    if (isFullPath) {
        settings.push({ key: PATH_STYLE_KEYWORD, value: buildText(FULL_PATH_NAME) });
    }
    if (textType === undefined && isSlider) {
        settings.push({ key: INPUT_KEYWORD, value: buildText(SLIDER_NAME) });
    }
    if (step !== undefined) {
        settings.push({ key: STEP_KEYWORD, value: buildNumber(step) });
    }
    if (formula !== undefined) {
        settings.push({ key: FORMULA_KEYWORD, value: buildText(formula) });
    }
    if (itemTemplateKey !== undefined) {
        const reference = { key: REFERENCE_KEYWORD, value: buildReferenceText(itemTemplateKey) };
        settings.push({ key: "items", value: buildObject([reference]) });
    }
    if (itemTemplateKey === undefined && (itemKind !== undefined || items !== undefined)) {
        settings.push({ key: "items", value: buildItemSchema(itemKind, items) });
    }
    const properties: Field[] = [];
    const requiredKeys: string[] = [];
    for (const [key, fieldShape] of fields ?? []) {
        const fieldSchema = buildSchema(fieldShape);
        if (fieldSchema.fields.length > 0) {
            properties.push({ key, value: fieldSchema });
        }
        if (fieldShape.isRequired) {
            requiredKeys.push(key);
        }
    }
    const fieldKeywords: Field[] = [];
    if (properties.length > 0) {
        fieldKeywords.push({ key: "properties", value: buildObject(properties) });
    }
    if (requiredKeys.length > 0) {
        fieldKeywords.push({ key: "required", value: buildTextList(requiredKeys) });
    }
    // a setting replaces a keyword that Jastri could not read, such as one from a newer version
    const written = [...leadingKeywords, ...settings, ...fieldKeywords];
    const keptKeywords = otherKeywords.filter(({ key }) => {
        const isOfOldType = key === INPUT_KEYWORD || key === FORMAT_KEYWORD; // says that it is no ID
        const isStale = textType === "identifier" && isOfOldType;
        return !isStale && !written.some((keyword) => keyword.key === key);
    });
    return buildObject([...leadingKeywords, ...keptKeywords, ...settings, ...fieldKeywords]);
}

function buildItemSchema(itemKind: ItemKind | undefined, items: Shape | undefined): JsonValue {
    if (itemKind === "mixed" && items === undefined) {
        return { kind: "boolean", id: buildId(), isTrue: true };
    }
    const { fields } = buildSchema(items ?? EMPTY_SHAPE);
    if (itemKind === undefined || itemKind === "mixed") {
        return buildObject(fields);
    }
    // a cleared number is null, so other tools must accept one
    const type = { key: "type", value: buildTextList([ITEM_KIND_TYPES[itemKind], "null"]) };
    return buildObject([type, ...fields.filter(({ key }) => key !== "type")]);
}

function buildReferenceText(templateKey: string): JsonValue {
    return buildText(REFERENCE_START + encodeURIComponent(escapePointerPart(templateKey)));
}

function buildObject(fields: readonly Field[]): ObjectValue {
    return { kind: "object", id: buildId(), fields };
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
