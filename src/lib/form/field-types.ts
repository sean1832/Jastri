import BracesIcon from "@lucide/svelte/icons/braces";
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import CircleDotIcon from "@lucide/svelte/icons/circle-dot";
import CircleSlashIcon from "@lucide/svelte/icons/circle-slash";
import FileIcon from "@lucide/svelte/icons/file";
import FingerprintIcon from "@lucide/svelte/icons/fingerprint-pattern";
import HashIcon from "@lucide/svelte/icons/hash";
import LinkIcon from "@lucide/svelte/icons/link";
import ListIcon from "@lucide/svelte/icons/list";
import PaletteIcon from "@lucide/svelte/icons/palette";
import TextAlignStartIcon from "@lucide/svelte/icons/text-align-start";
import ToggleLeftIcon from "@lucide/svelte/icons/toggle-left";
import TypeIcon from "@lucide/svelte/icons/type";
import type { Component } from "svelte";
import type { JastriDocument } from "../document/document";
import { changeSettings, findSharingValues, resolveShape } from "../document/edits";
import { isFullPath } from "../document/file-path-text";
import { findIdentifierStyle } from "../document/identifier-text";
import { isNumberText } from "../document/json";
import type { Settings, Shape, TextType } from "../document/shape";
import { buildId, indentObject } from "../document/value";
import type { JsonValue } from "../document/value";
import { isForBoolean } from "../formula/formulas";
import { readOptions } from "./options-text";

/** What the user picks when adding a value. */
export type FieldType = JsonValue["kind"] | TextType;

/** A setting that the user changes in the settings form. */
export type SettingName = Exclude<keyof Settings, "textType" | "templateKey" | "itemKind" | "itemTemplateKey">;

/** How a field type looks in a menu, and what the user can set for it. */
export interface FieldTypeLook {
    readonly type: FieldType;
    readonly label: string;
    readonly icon: Component;
    /** What the file holds. */
    readonly kind: JsonValue["kind"];
    /** Undefined for a type that is not derived from Text. */
    readonly textType?: TextType;
    /** Settings in the settings form, in order. Undefined for a type without any. */
    readonly settings?: readonly SettingName[];
}

/** Every field type, in menu order. */
export const FIELD_TYPES: readonly FieldTypeLook[] = [
    { type: "text", label: "Text", icon: TypeIcon, kind: "text" },
    { type: "multiline", label: "Multiline", icon: TextAlignStartIcon, kind: "text", textType: "multiline" },
    { type: "dateTime", label: "Date and time", icon: CalendarClockIcon, kind: "text", textType: "dateTime" },
    { type: "color", label: "Colour", icon: PaletteIcon, kind: "text", textType: "color" },
    { type: "url", label: "URL", icon: LinkIcon, kind: "text", textType: "url" },
    {
        type: "filePath",
        label: "File path",
        icon: FileIcon,
        kind: "text",
        textType: "filePath",
        settings: ["isFullPath"],
    },
    { type: "choice", label: "Choice", icon: CircleDotIcon, kind: "text", textType: "choice", settings: ["options"] },
    {
        type: "identifier",
        label: "ID",
        icon: FingerprintIcon,
        kind: "text",
        textType: "identifier",
        settings: ["identifierFormat", "isCompact"],
    },
    {
        type: "number",
        label: "Number",
        icon: HashIcon,
        kind: "number",
        settings: ["minimum", "maximum", "isInteger", "isSlider", "step", "formula"], // the formula grows downward
    },
    { type: "boolean", label: "Boolean", icon: ToggleLeftIcon, kind: "boolean", settings: ["formula"] },
    { type: "object", label: "Object", icon: BracesIcon, kind: "object" },
    { type: "list", label: "List", icon: ListIcon, kind: "list" },
    { type: "null", label: "Null", icon: CircleSlashIcon, kind: "null" },
];

/**
 * Look of one field type.
 *
 * @param type - Field type to look up.
 * @returns Its entry in the list of field types.
 * @throws Error for a type that is not in the list.
 */
export function getFieldTypeLook(type: FieldType): FieldTypeLook {
    const look = FIELD_TYPES.find((entry) => entry.type === type);
    if (look === undefined) {
        throw new Error(`Field type must be in FIELD_TYPES: ${type}.`);
    }
    return look;
}

/**
 * Field type of a value.
 *
 * @param value - Value to look at.
 * @param shape - Settings of its place.
 * @returns Text type for a text that has one, number for a null with a limit, number or boolean for a null with a
 * formula, otherwise the kind of the value.
 */
export function getFieldType(value: JsonValue, shape: Shape): FieldType {
    if (value.kind === "text" && shape.textType !== undefined) {
        return shape.textType;
    }
    if (value.kind === "null" && shape.formula !== undefined) {
        return isForBoolean(shape.formula) ? "boolean" : "number"; // a blank result
    }
    const isLimited = shape.minimum !== undefined || shape.maximum !== undefined || shape.isInteger === true;
    if (value.kind === "null" && isLimited) {
        return "number"; // cleared
    }
    return value.kind;
}

/**
 * Whether the user has just cleared a value.
 *
 * @param newValue - Value that the box gives.
 * @param type - Field type of the box.
 * @returns False for a Text and a Multiline, where an empty text is a value like any other.
 */
export function isCleared(newValue: JsonValue, type: FieldType): boolean {
    if (newValue.kind === "text") {
        return newValue.text === "" && type !== "text" && type !== "multiline";
    }
    return newValue.kind === "null";
}

/**
 * First value of a new field or item.
 *
 * @param type - Field type to start with.
 * @returns New value with nothing filled in, also for an ID. A number is 0, since a null would not be a number.
 */
export function buildFirstValue(type: FieldType): JsonValue {
    const id = buildId();
    const { kind } = getFieldTypeLook(type);
    switch (kind) {
        case "text":
            return { kind: "text", id, text: "" };
        case "number":
            return { kind: "number", id, text: "0" };
        case "boolean":
            return { kind: "boolean", id, isTrue: false };
        case "null":
            return { kind: "null", id };
        case "object":
            return { kind: "object", id, fields: [] };
        case "list":
            return { kind: "list", id, items: [] };
        default:
            return kind satisfies never;
    }
}

/**
 * Whether a field type needs other settings than a place has.
 *
 * @param type - Field type to show.
 * @param shape - Settings of the place.
 * @returns True for another type of text. The settings of a place only matter to the texts in it.
 */
export function needsTypeSettings(type: FieldType, shape: Shape): boolean {
    const { kind, textType } = getFieldTypeLook(type);
    return kind === "text" && textType !== shape.textType;
}

/**
 * Document with one value shown as a field type. Inside a list, this reaches the texts of every item.
 *
 * @param document - Document to edit.
 * @param id - Id of the value. It already holds the kind of the type.
 * @param type - Field type to show.
 * @returns New document, or the same document when the settings fit already. The texts become the options of a choice.
 */
export function setFieldType(document: JastriDocument, id: number, type: FieldType): JastriDocument {
    if (!needsTypeSettings(type, resolveShape(document, id))) {
        return document;
    }
    return changeSettings(document, id, buildTypeSettings(type, findSharingValues(document, id)));
}

/**
 * Settings that make texts show as a field type.
 *
 * @param type - Text or a text type.
 * @param values - Values that share the settings.
 * @returns Settings to change. The texts among the values become the options of a choice, and the first ID among them
 * gives its style to an ID. The first path gives its style to a file path.
 */
export function buildTypeSettings(type: FieldType, values: readonly JsonValue[]): Settings {
    const { textType } = getFieldTypeLook(type);
    const texts = values.map((value) => (value.kind === "text" ? value.text : ""));
    const options = textType === "choice" ? readOptions(texts.join("\n")) : undefined;
    const styles = textType === "identifier" ? texts.map((text) => findIdentifierStyle(text)) : [];
    const style = styles.find((found) => found !== null);
    const firstPath = textType === "filePath" ? texts.find((text) => text !== "") : undefined;
    return {
        textType,
        options,
        identifierFormat: style?.identifierFormat,
        isCompact: style?.isCompact,
        isFullPath: firstPath !== undefined && isFullPath(firstPath) ? true : undefined,
    };
}

/**
 * Value in another field type, such as the text `39` as a number.
 *
 * @param value - Value to convert.
 * @param type - Field type to convert to.
 * @returns New value, or the same value between two types of text. Null when the change would lose data.
 */
export function convertValue(value: JsonValue, type: FieldType): JsonValue | null {
    const { kind } = getFieldTypeLook(type);
    if (value.kind === "text" && kind === "text") {
        return value;
    }
    const text = readAsText(value);
    if (kind === "text" && text !== null) {
        return { kind: "text", id: buildId(), text };
    }
    if (kind === "number" && text !== null && isNumberText(text.trim())) {
        return { kind: "number", id: buildId(), text: text.trim() };
    }
    if (kind === "boolean" && (text === "true" || text === "false")) {
        return { kind: "boolean", id: buildId(), isTrue: text === "true" };
    }
    if (kind === "list" && text !== null && text !== "") {
        return { kind: "list", id: buildId(), items: [{ value: { ...value, id: buildId() } }] };
    }
    if (kind === "list" && value.kind === "object" && value.fields.length > 0) {
        return { kind: "list", id: buildId(), items: [{ value: { ...indentObject(value), id: buildId() } }] };
    }
    return isUnfilled(value) ? buildFirstValue(type) : null;
}

// null for a value without a text of its own
function readAsText(value: JsonValue): string | null {
    switch (value.kind) {
        case "text":
        case "number":
            return value.text;
        case "boolean":
            return String(value.isTrue);
        case "null":
        case "object":
        case "list":
            return null;
        default:
            return value satisfies never;
    }
}

// holds no more than a value that was just added
function isUnfilled(value: JsonValue): boolean {
    switch (value.kind) {
        case "text":
            return value.text === "";
        case "number":
            return value.text === "0";
        case "boolean":
            return !value.isTrue;
        case "null":
            return true;
        case "object":
            return value.fields.length === 0;
        case "list":
            return value.items.length === 0;
        default:
            return value satisfies never;
    }
}
