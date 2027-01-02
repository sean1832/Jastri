import { writeResult } from "../formula/calculation";
import type { FormulaMistakes, FormulaResult, ResultKind, ResultValue } from "../formula/calculation";
import type { FieldPath, PathStep } from "../formula/field-path";
import type { FieldValue, FindFieldValue, Literal } from "../formula/field-value";
import { calculateFormula, calculateFromItself, findDependentKeys, readFormulas } from "../formula/formulas";
import type { Formula } from "../formula/formulas";
import { findItemIndexes, resolveItemStep } from "../formula/list-item";
import { roundOff } from "../formula/rounding-error";
import { writeText } from "../formula/tokens";
import type { Problem } from "./checks";
import type { JastriDocument } from "./document";
import { findItemLiteral, findLastValue, findStepItem } from "./formula-path";
import type { FindJsonValue } from "./formula-path";
import { addMissingField } from "./missing-fields";
import { hasFormulas } from "./schema";
import type { Schema } from "./schema";
import { EMPTY_SHAPE } from "./shape";
import type { Shape } from "./shape";
import { buildEntryHomes, findContentHome, readHomeShape } from "./shape-home";
import type { ShapeHome } from "./shape-home";
import { findItemTemplate, findOwnTemplate, resolveItemShape } from "./template";
import type { Template } from "./template";
import { buildFindEntry, buildId, isPrimitive } from "./value";
import type { BooleanValue, Entry, Item, JsonValue, ListValue, NullValue, NumberValue, ObjectValue } from "./value";

// a formula uses the values that the file holds, also where another formula should have given another one. Each mistake
// then shows at one field, and not at every field that uses it

/** Field that a formula can name, the same field of every item in a list, or one item. */
export interface FormulaField {
    /** Key of the field. For an item, its index in brackets, such as `[0]`. */
    readonly key: string;
    /** Type of the value. Blank for one that is not filled in. */
    readonly kind: "number" | "boolean" | "text" | "object" | "list" | "blank";
    /**
     * Value as in the file, a text without quotes. `{3}` for an object with three fields, and `[3]` for a list with
     * three items. Empty for a blank field. The first few values for a field of items, texts in quotes.
     */
    readonly text: string;
    /** Whether it is a field of the items of a list. Undefined for no. */
    readonly isOfItems?: boolean;
    /** Texts that a Choice field offers. Undefined for any other field, and for one without options. */
    readonly options?: readonly string[];
    /** Whether a formula that names the field would use its own result. */
    readonly isCircular: boolean;
    /** Fields inside an object, or inside the items of a list, in their order. Undefined where no field can be inside. */
    readonly findFields?: () => readonly FormulaField[];
    /** Items of a list. Undefined for any other field. */
    readonly items?: FormulaItems;
}

/** Items of a list that a formula can name. */
export interface FormulaItems {
    readonly list: ListValue;
    /** Gives an item by its index, which must be there. */
    readonly describe: (index: number) => FormulaField;
}

/** What tells about the fields of an object, beside their values. */
export interface ObjectSettings {
    /** Settings of the object. */
    readonly shape: Shape;
    /** Object of a template that stands for it. Undefined for one that follows none. */
    readonly templateObject?: ObjectValue;
    /** Templates of the file, for the copies inside the object. */
    readonly templates: readonly Template[];
}

/** What a formula has to do with the other fields of its object. */
export interface FormulaDetails {
    /** Key of the field with the formula. */
    readonly key: string;
    /** Fields of the object, in their order. */
    readonly fields: readonly FormulaField[];
    /** What the formula gives now, also when the file holds another value. Undefined without a formula. */
    readonly result?: FormulaResult;
    /** What a formula that uses its own field gives once, from the value in the field. Undefined for any other one. */
    readonly resultOnce?: FormulaResult;
}

/** What a field with a formula holds. */
type ResultJson = NumberValue | BooleanValue | NullValue;

/** What is wrong with a formula or its result. */
export interface ResultProblem extends Problem {
    /** Result that the field should have. Undefined for a formula with a mistake. */
    readonly result?: ResultValue;
}

/** A value and the home of its place. */
interface PlacedValue {
    readonly value: JsonValue;
    readonly home: ShapeHome;
}

/** An object with what tells about it. */
interface DescribedObject {
    /** Undefined for one that is cleared out of a copy. */
    readonly object?: ObjectValue;
    readonly settings: ObjectSettings;
}

/** An object before an edit. */
interface OldObject {
    readonly object: ObjectValue;
    readonly shape: Shape;
}

const READ_ITEMS_MAX = 1000; // to know the fields of a list for the editor. It may hold many more
const SHOWN_VALUES_MAX = 3; // of the items of a list

const NO_PROBLEMS: ReadonlyMap<string, ResultProblem> = new Map();

// a text that another program wrote stays
const RESULT_HOLDERS: readonly JsonValue["kind"][] = ["number", "boolean", "null"];

// a shape never changes, and every item of a list may share one
const formulasByShape = new WeakMap<Shape, readonly Formula[]>();

/**
 * Document with the results that an edit changes, those of the formulas that use them included. A result stays when
 * nothing that its formula uses has changed, and when the formula has a mistake.
 *
 * @param before - Document before the edit.
 * @param after - Document after the edit.
 * @returns New document, or the one after the edit when no result changes.
 */
export function updateResults(before: JastriDocument, after: JastriDocument): JastriDocument {
    if (before === after || !hasFormulas(after.schema)) {
        return after;
    }
    const oldRoot: PlacedValue = { value: before.root, home: { place: [], base: before.root } };
    const root = updateValue({ value: after.root, home: { place: [], base: after.root } }, oldRoot, before, after);
    const templates = after.schema.templates.map((template) => {
        const home: ShapeHome = { templateKey: template.key, place: [] };
        const oldTemplate = before.schema.templates.find(({ key }) => key === template.key);
        const old = oldTemplate && { value: oldTemplate.value, home };
        const value = updateValue({ value: template.value, home }, old, before, after);
        return value === template.value || isPrimitive(value) ? template : { ...template, value };
    });
    const isSameTemplates = templates.every((template, index) => template === after.schema.templates[index]);
    if (root === after.root && isSameTemplates) {
        return after;
    }
    return { ...after, root, schema: isSameTemplates ? after.schema : { ...after.schema, templates } };
}

/**
 * Problems of the fields of an object that have a formula.
 *
 * @param object - Object that holds the fields.
 * @param settings - Settings of the object.
 * @returns Problems by key. One with a result offers to set it. A field that only the template has is there too.
 */
export function findResultProblems(object: ObjectValue, settings: ObjectSettings): ReadonlyMap<string, ResultProblem> {
    const formulas = readShapeFormulas(settings.shape);
    if (formulas.length === 0) {
        return NO_PROBLEMS;
    }
    const values = findValues(object);
    const templateValues = findValues(settings.templateObject);
    const findValue = buildFindValue(values, settings);
    const problems = new Map<string, ResultProblem>();
    for (const formula of formulas) {
        const { key } = formula;
        const value = values.get(key);
        if (value === undefined && !templateValues.has(key)) {
            continue; // settings of a field that is gone
        }
        const label = key === "" ? '""' : key;
        const result = calculateFormula(formula, findValue, findResultKind(value, templateValues.get(key)));
        if (result.kind === "mistakes") {
            problems.set(key, { message: `${label}: ${summarizeMistakes(result)}` });
        } else if (!isResult(value, result)) {
            problems.set(key, { message: `${label} must be ${writeResult(result)}, as its formula gives.`, result });
        }
    }
    return problems;
}

/**
 * Fields that the formula of a field can name, and its result.
 *
 * @param object - Object that holds the fields.
 * @param settings - Settings of the object.
 * @param key - Key of the field with the formula.
 * @returns Details of the formula.
 */
export function findFormulaDetails(object: ObjectValue, settings: ObjectSettings, key: string): FormulaDetails {
    const formulas = readShapeFormulas(settings.shape);
    const values = findValues(object);
    const formula = formulas.find((one) => one.key === key);
    const findValue = buildFindValue(values, settings);
    const resultKind = findResultKind(values.get(key), findValues(settings.templateObject).get(key));
    return {
        key,
        fields: findFormulaFields(object, settings, findDependentKeys(formulas, key)),
        result: formula && calculateFormula(formula, findValue, resultKind),
        resultOnce: formula && calculateFromItself(formula, findValue, resultKind),
    };
}

/**
 * Field that a path leads to.
 *
 * @param fields - Fields of the object that the path starts at.
 * @param path - Steps that lead to the field.
 * @returns Field or item, undefined when the path leads nowhere. So does a lookup that finds not exactly one item.
 */
export function findFormulaField(fields: readonly FormulaField[], path: FieldPath): FormulaField | undefined {
    const [firstKey, ...steps] = path;
    let field = fields.find(({ key }) => key === firstKey);
    for (const step of steps) {
        field =
            typeof step === "string"
                ? field?.findFields?.().find(({ key }) => key === step)
                : field?.items && findFormulaItem(fields, field.items, step);
    }
    return field;
}

function findFormulaItem(
    fields: readonly FormulaField[],
    { list, describe }: FormulaItems,
    step: Exclude<PathStep, string>,
): FormulaField | undefined {
    const itemStep = resolveItemStep(step, (path) => readFieldLiteral(findFormulaField(fields, path)));
    const [index, ...others] = itemStep === undefined ? [] : findItemIndexes(list.items, itemStep, findItemLiteral);
    return index === undefined || others.length > 0 ? undefined : describe(index);
}

/**
 * Value of a field that a lookup can find an item by.
 *
 * @param field - Field that a formula can name. Undefined for one that is not there.
 * @returns Value, undefined for any other kind and for a field of the items of a list.
 */
export function readFieldLiteral(field: FormulaField | undefined): Literal | undefined {
    if (field === undefined || field.isOfItems) {
        return undefined;
    }
    const { kind, text } = field;
    switch (kind) {
        case "number":
            return { kind, number: Number(text) };
        case "boolean":
            return { kind, isTrue: text === "true" };
        case "text":
            return { kind, text };
        default:
            return undefined;
    }
}

// those of an object inside never depend on what is around it, so only the first level has circular ones
function findFormulaFields(
    object: ObjectValue | undefined,
    settings: ObjectSettings,
    dependentKeys: ReadonlySet<string>,
): readonly FormulaField[] {
    const values = findValues(object);
    const templateValues = findValues(settings.templateObject);
    return [...new Set([...values.keys(), ...templateValues.keys()])].flatMap((key): FormulaField[] => {
        const value = values.get(key);
        const templateValue = templateValues.get(key); // a blank value does not tell its type
        const common = { key, isCircular: dependentKeys.has(key) };
        if (value === undefined && templateValue?.kind === "object") {
            return [{ ...common, ...describeObject(undefined, findFieldSettings(templateValue, key, settings)) }];
        }
        if (value === undefined || value.kind === "null") {
            return templateValue?.kind === "object" || templateValue?.kind === "list"
                ? []
                : [{ ...common, kind: "blank", text: "", options: findFieldShape(settings, key).options }];
        }
        return [
            { ...common, ...describeValue(value, findFieldShape(settings, key), templateValue, settings.templates) },
        ];
    });
}

// `shape` and `templateValue` are those of its place
function describeValue(
    value: JsonValue,
    shape: Shape,
    templateValue: JsonValue | undefined,
    templates: readonly Template[],
): Omit<FormulaField, "key" | "isCircular"> {
    switch (value.kind) {
        case "number":
        case "text":
            return { kind: value.kind, text: value.text, options: shape.options };
        case "boolean":
            return { kind: value.kind, text: String(value.isTrue) };
        case "null":
            return { kind: "blank", text: "", options: shape.options };
        case "object":
            return describeObject(value, findInnerSettings(value, shape, templateValue, templates));
        case "list":
            return describeList(value, shape, templates);
        default:
            return value satisfies never;
    }
}

function findFieldShape({ shape }: ObjectSettings, key: string): Shape {
    return shape.fields?.get(key) ?? EMPTY_SHAPE;
}

function describeObject(
    object: ObjectValue | undefined,
    settings: ObjectSettings,
): Pick<FormulaField, "kind" | "text" | "findFields"> {
    const findFields = (): readonly FormulaField[] => findFormulaFields(object, settings, new Set());
    return { kind: "object", text: `{${object?.fields.length ?? 0}}`, findFields };
}

function describeList(
    list: ListValue,
    shape: Shape,
    templates: readonly Template[],
): Pick<FormulaField, "kind" | "text" | "findFields" | "items"> {
    const { itemShape, templateItem } = findItemSettings(list, shape, templates);
    const buildItem = (object: ObjectValue, isBlank = false): DescribedObject => {
        const settings = findInnerSettings(object, itemShape, templateItem, templates);
        return { object: isBlank ? undefined : object, settings };
    };
    const objects = list.items.slice(0, READ_ITEMS_MAX).flatMap(({ value }) => {
        return value.kind === "object" ? [buildItem(value)] : [];
    });
    if (list.items.length === 0 && templateItem?.kind === "object") {
        objects.push(buildItem(templateItem, true));
    }
    const findFields = (): readonly FormulaField[] => {
        return joinItemFields(
            objects.flatMap(({ object, settings }) => findFormulaFields(object, settings, new Set())),
        );
    };
    const describe = (index: number): FormulaField => {
        const described = describeValue(list.items[index].value, itemShape, templateItem, templates);
        return { key: `[${index}]`, isCircular: false, ...described };
    };
    return {
        kind: "list",
        text: `[${list.items.length}]`,
        findFields: objects.length > 0 ? findFields : undefined,
        items: { list, describe },
    };
}

// one field for those with the same key. A list inside a list is left out, as no formula can use it
function joinItemFields(fields: readonly FormulaField[]): readonly FormulaField[] {
    const fieldsByKey = new Map<string, FormulaField[]>();
    for (const field of fields) {
        const sameFields = fieldsByKey.get(field.key) ?? [];
        sameFields.push(field);
        fieldsByKey.set(field.key, sameFields);
    }
    return [...fieldsByKey.values()].flatMap((sameFields): FormulaField[] => {
        const filledFields = sameFields.filter(({ kind }) => kind !== "blank");
        const { key, kind, options } = filledFields.at(0) ?? sameFields[0];
        if (kind === "list") {
            return [];
        }
        const shown = filledFields.slice(0, SHOWN_VALUES_MAX);
        const texts = shown.map((field) => (field.kind === "text" ? writeText(field.text) : field.text));
        const text = [...texts, ...(filledFields.length > shown.length ? ["..."] : [])].join(", ");
        const findFields =
            kind === "object"
                ? () => joinItemFields(filledFields.flatMap((field) => field.findFields?.() ?? []))
                : undefined;
        return [{ key, kind, text, options, isOfItems: true, isCircular: false, findFields }];
    });
}

/**
 * What a calculation finds in a field of an object.
 *
 * @param object - Object that holds the field.
 * @param settings - Settings of the object.
 * @param key - Key of the field.
 * @returns Value, undefined for a field that is not there.
 */
export function findFieldValue(object: ObjectValue, settings: ObjectSettings, key: string): FieldValue | undefined {
    return buildFindValue(findValues(object), settings)(key);
}

/**
 * JSON value of a result.
 *
 * @param result - Result of a formula.
 * @param id - Id of the value.
 * @returns Number, boolean, or null for a blank result.
 */
export function buildResult(result: ResultValue, id: number): ResultJson {
    switch (result.kind) {
        case "number":
            return { kind: "number", id, text: writeResult(result) };
        case "boolean":
            return { kind: "boolean", id, isTrue: result.isTrue };
        case "blank":
            return { kind: "null", id };
        default:
            return result satisfies never;
    }
}

/**
 * Object of a template that stands for the object at a home.
 *
 * @param schema - Schema of the document.
 * @param home - Home of the settings inside the object.
 * @returns Object, undefined for a home outside a template and inside a list of the template.
 */
export function findTemplateObject({ templates }: Schema, { templateKey, place }: ShapeHome): ObjectValue | undefined {
    let value: JsonValue | undefined = templates.find(({ key }) => key === templateKey)?.value;
    for (const step of place) {
        value = value?.kind === "object" ? value.fields.find(({ key }) => key === step)?.value : undefined;
    }
    return value?.kind === "object" ? value : undefined;
}

// one line for each formula, as the formula editor shows the others
function summarizeMistakes({ mistakes }: FormulaMistakes): string {
    const messages = new Set(mistakes.map(({ message }) => message));
    const [first] = messages;
    return messages.size === 1 ? first : `${first} And ${messages.size - 1} more.`;
}

// ============ update ============

// the objects inside come first. The same value when no result changes
function updateValue(
    { value, home }: PlacedValue,
    old: PlacedValue | undefined,
    before: JastriDocument,
    after: JastriDocument,
): JsonValue {
    if (isPrimitive(value) || (value === old?.value && before.schema === after.schema)) {
        return value;
    }
    const contentHome = findContentHome(after.schema, home, value);
    const findHome = buildEntryHomes(after.schema, contentHome, value);
    const oldValue = old?.value.id === value.id && !isPrimitive(old.value) ? old.value : undefined;
    const oldContentHome = old && oldValue && findContentHome(before.schema, old.home, oldValue);
    const findOldHome = oldContentHome && oldValue && buildEntryHomes(before.schema, oldContentHome, oldValue);
    const oldEntries: readonly Entry[] = (oldValue?.kind === "object" ? oldValue.fields : oldValue?.items) ?? [];
    const findOldEntry = buildFindEntry(oldEntries);

    function updateEntry<E extends Entry>(entry: E, index: number): E {
        if (isPrimitive(entry.value)) {
            return entry;
        }
        const oldEntry = findOldEntry(entry.value.id, index);
        const oldPlaced = oldEntry && findOldHome && { value: oldEntry.value, home: findOldHome(oldEntry) };
        const newValue = updateValue({ value: entry.value, home: findHome(entry) }, oldPlaced, before, after);
        return newValue === entry.value ? entry : { ...entry, value: newValue };
    }

    if (value.kind === "list") {
        const items: readonly Item[] = value.items.map(updateEntry);
        return items.every((item, index) => item === value.items[index]) ? value : { ...value, items };
    }
    const fields = value.fields.map(updateEntry);
    const object = fields.every((field, index) => field === value.fields[index]) ? value : { ...value, fields };
    const oldObject =
        oldValue?.kind === "object" && oldContentHome !== undefined
            ? { object: oldValue, shape: readHomeShape(before.schema, oldContentHome) }
            : undefined;
    return updateObject(object, oldObject, contentHome, after);
}

function updateObject(
    object: ObjectValue,
    old: OldObject | undefined,
    contentHome: ShapeHome,
    document: JastriDocument,
): JsonValue {
    const shape = readHomeShape(document.schema, contentHome);
    const formulas = readShapeFormulas(shape);
    if (formulas.length === 0) {
        return object;
    }
    const values = findValues(object);
    const oldValues = findValues(old?.object);
    const changedKeys = findChangedKeys(values, shape, old);
    const templateObject = findTemplateObject(document.schema, contentHome);
    const templateValues = findValues(templateObject);
    const findValue = buildFindValue(values, { shape, templateObject, templates: document.schema.templates });
    const isSameAt = buildIsSameAt(
        (key) => values.get(key),
        (key) => oldValues.get(key),
    );
    const isChanged = ([key, ...innerPath]: FieldPath): boolean => {
        return changedKeys.has(key) || !isSameAt(values.get(key), oldValues.get(key), innerPath);
    };
    const results = new Map<string, ResultJson>();
    for (const formula of formulas) {
        const { key, usedPaths } = formula;
        const isAffected = changedKeys.has(key) || usedPaths.some(isChanged);
        const value = values.get(key);
        const canHold = value === undefined ? templateValues.has(key) : RESULT_HOLDERS.includes(value.kind);
        if (!isAffected || !canHold) {
            continue;
        }
        const result = calculateFormula(formula, findValue, findResultKind(value, templateValues.get(key)));
        if (result.kind === "mistakes" || isResult(value, result)) {
            continue;
        }
        const newValue = buildResult(result, value?.id ?? buildId());
        values.set(key, newValue); // for the formulas that come after
        changedKeys.add(key);
        results.set(key, newValue);
    }
    return putResults(object, results, templateObject, document);
}

function putResults(
    object: ObjectValue,
    results: ReadonlyMap<string, ResultJson>,
    templateObject: ObjectValue | undefined,
    document: JastriDocument,
): JsonValue {
    if (results.size === 0) {
        return object;
    }
    const keys = new Set(object.fields.map(({ key }) => key));
    const fields = object.fields.map((field) => {
        const value = results.get(field.key);
        return value === undefined ? field : { ...field, value: { ...value, id: field.value.id } }; // a key may repeat
    });
    let filled: JastriDocument = { ...document, root: { ...object, fields } };
    for (const [key, value] of results) {
        if (!keys.has(key) && templateObject !== undefined) {
            filled = addMissingField(filled, object.id, templateObject, { key, value });
        }
    }
    return filled.root;
}

// keys with another value or formula than before. All of them for a new object
function findChangedKeys(
    values: ReadonlyMap<string, JsonValue>,
    shape: Shape,
    old: OldObject | undefined,
): Set<string> {
    const keys = new Set([...values.keys(), ...(shape.fields?.keys() ?? [])]);
    if (old === undefined) {
        return keys;
    }
    const oldValues = findValues(old.object);
    const changedKeys = new Set<string>();
    for (const key of [...keys, ...oldValues.keys()]) {
        const isSameFormula = shape.fields?.get(key)?.formula === old.shape.fields?.get(key)?.formula;
        if (!isSameFormula || !isSameValue(values.get(key), oldValues.get(key))) {
            changedKeys.add(key);
        }
    }
    return changedKeys;
}

// minifying makes new records of the same values
function isSameValue(value: JsonValue | undefined, other: JsonValue | undefined): boolean {
    if (value?.kind === "number" && other?.kind === "number") {
        return value.text === other.text;
    }
    if (value?.kind === "text" && other?.kind === "text") {
        return value.text === other.text;
    }
    if (value?.kind === "boolean" && other?.kind === "boolean") {
        return value.isTrue === other.isTrue;
    }
    return value?.kind === other?.kind; // what is inside an object or a list has a path of its own
}

// whether a path leads to the same values, those of every item when a list is on the way. The functions give the fields
// that a lookup uses, now and before
function buildIsSameAt(
    findValue: FindJsonValue,
    findOldValue: FindJsonValue,
): (value: JsonValue | undefined, old: JsonValue | undefined, path: readonly PathStep[]) => boolean {
    return function isSameAt(value, old, path): boolean {
        if (value === old) {
            return true;
        }
        const [step, ...innerPath] = path;
        if (value?.kind === "list" && old?.kind === "list") {
            if (step !== undefined && typeof step !== "string") {
                const item = findStepItem(value, step, findValue)?.value;
                const oldItem = findStepItem(old, step, findOldValue)?.value;
                return item !== undefined && oldItem !== undefined && isSameAt(item, oldItem, innerPath);
            }
            const { items } = old;
            return (
                value.items.length === items.length &&
                value.items.every((item, index) => isSameAt(item.value, items[index].value, path))
            );
        }
        if (typeof step !== "string" || value?.kind !== "object" || old?.kind !== "object") {
            return isSameValue(value, old);
        }
        return isSameAt(findLastValue(value, step), findLastValue(old, step), innerPath);
    };
}

// ============ formulas and values ============

// in the order of their calculation
function readShapeFormulas(shape: Shape): readonly Formula[] {
    const known = formulasByShape.get(shape);
    if (known !== undefined) {
        return known;
    }
    const texts = new Map<string, string>();
    for (const [key, { formula }] of shape.fields ?? []) {
        if (formula !== undefined) {
            texts.set(key, formula);
        }
    }
    const formulas = readFormulas(texts);
    formulasByShape.set(shape, formulas);
    return formulas;
}

// the last one of a repeated key, as most programs read it
function findValues(object: ObjectValue | undefined): Map<string, JsonValue> {
    return new Map(object?.fields.map(({ key, value }) => [key, value]));
}

function buildFindValue(values: ReadonlyMap<string, JsonValue>, settings: ObjectSettings): FindFieldValue {
    const { templates } = settings;
    const templateValues = findValues(settings.templateObject);
    const lists = new Map<string, FieldValue>(); // several formulas may use the items of one list
    return (key): FieldValue | undefined => {
        const value = values.get(key);
        const templateValue = templateValues.get(key);
        if (value === undefined) {
            // one that is cleared out of a copy is blank
            return templateValue?.kind === "object"
                ? buildObjectValue(undefined, findFieldSettings(templateValue, key, settings))
                : templateValue && { kind: "blank" };
        }
        if (value.kind !== "list") {
            return buildFieldValue(value, findFieldShape(settings, key), templateValue, templates);
        }
        const list = lists.get(key) ?? buildFieldValue(value, findFieldShape(settings, key), templateValue, templates);
        lists.set(key, list);
        return list;
    };
}

function buildFieldValue(
    value: JsonValue,
    shape: Shape,
    templateValue: JsonValue | undefined,
    templates: readonly Template[],
): FieldValue {
    switch (value.kind) {
        case "number":
            return { kind: "number", number: Number(value.text) };
        case "null":
            return { kind: "blank" };
        case "text":
            return { kind: "text", text: value.text };
        case "boolean":
            return { kind: "boolean", isTrue: value.isTrue };
        case "object":
            return buildObjectValue(value, findInnerSettings(value, shape, templateValue, templates));
        case "list":
            return buildListValue(value, shape, templates);
        default:
            return value satisfies never;
    }
}

function buildListValue(list: ListValue, shape: Shape, templates: readonly Template[]): FieldValue {
    let items: readonly FieldValue[] | undefined;
    return {
        kind: "list",
        findItems() {
            const { itemShape, templateItem } = findItemSettings(list, shape, templates);
            items ??= list.items.map(({ value }) => buildFieldValue(value, itemShape, templateItem, templates));
            return items;
        },
    };
}

// undefined for an object that is cleared out of a copy
function buildObjectValue(object: ObjectValue | undefined, settings: ObjectSettings): FieldValue {
    let findValue: FindFieldValue | undefined;
    return {
        kind: "object",
        findValue(key) {
            findValue ??= buildFindValue(findValues(object), settings); // mostly nothing looks inside
            return findValue(key);
        },
    };
}

function findFieldSettings(object: ObjectValue, key: string, settings: ObjectSettings): ObjectSettings {
    const templateValue = findValues(settings.templateObject).get(key);
    return findInnerSettings(object, findFieldShape(settings, key), templateValue, settings.templates);
}

// settings of an object at a place inside another value, where it may be the copy of a template
function findInnerSettings(
    object: ObjectValue,
    placeShape: Shape,
    placeTemplateValue: JsonValue | undefined,
    templates: readonly Template[],
): ObjectSettings {
    const template = findOwnTemplate(templates, placeShape, object);
    const templateValue = template?.value ?? placeTemplateValue;
    return {
        shape: template?.shape ?? placeShape,
        templateObject: templateValue?.kind === "object" ? templateValue : undefined,
        templates,
    };
}

// those that an item of a mixed list has of its own are left out, as they tell nothing about the values
function findItemSettings(
    list: ListValue,
    placeShape: Shape,
    templates: readonly Template[],
): { readonly itemShape: Shape; readonly templateItem?: JsonValue } {
    const listShape = findOwnTemplate(templates, placeShape, list)?.shape ?? placeShape;
    return {
        itemShape: resolveItemShape(templates, listShape),
        templateItem: findItemTemplate(templates, listShape)?.value,
    };
}

// undefined for a field that does not tell, such as a blank one without a template
function findResultKind(value: JsonValue | undefined, templateValue: JsonValue | undefined): ResultKind | undefined {
    const isBlank = value === undefined || value.kind === "null";
    const kind = isBlank ? templateValue?.kind : value.kind;
    return kind === "number" || kind === "boolean" ? kind : undefined;
}

function isResult(value: JsonValue | undefined, result: ResultValue): boolean {
    if (result.kind === "blank") {
        return value === undefined || value.kind === "null"; // a copy of a template may lack the field
    }
    if (result.kind === "boolean") {
        return value?.kind === "boolean" && value.isTrue === result.isTrue;
    }
    // `1.0` and a number with more digits than a result stand for the same one
    return value?.kind === "number" && roundOff(Number(value.text)) === result.number;
}
