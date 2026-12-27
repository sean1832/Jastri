import BracesIcon from "@lucide/svelte/icons/braces";
import BracketsIcon from "@lucide/svelte/icons/brackets";
import CircleSlashIcon from "@lucide/svelte/icons/circle-slash";
import HashIcon from "@lucide/svelte/icons/hash";
import ToggleLeftIcon from "@lucide/svelte/icons/toggle-left";
import TypeIcon from "@lucide/svelte/icons/type";
import type { Component } from "svelte";
import { buildId } from "../document/value";
import type { JsonValue } from "../document/value";

/** What the user picks when adding a value. */
export type FieldType = JsonValue["kind"];

/** How a field type looks in a menu. */
export interface FieldTypeLook {
    readonly type: FieldType;
    readonly label: string;
    readonly icon: Component;
}

/** Every field type, in menu order. */
export const FIELD_TYPES: readonly FieldTypeLook[] = [
    { type: "text", label: "Text", icon: TypeIcon },
    { type: "number", label: "Number", icon: HashIcon },
    { type: "boolean", label: "Boolean", icon: ToggleLeftIcon },
    { type: "group", label: "Group", icon: BracesIcon },
    { type: "list", label: "List", icon: BracketsIcon },
    { type: "null", label: "Null", icon: CircleSlashIcon },
];

/**
 * First value of a new field or item.
 *
 * @param type - Field type to start with.
 * @returns New value with nothing filled in. A number is 0, since a null would not be a number.
 */
export function buildFirstValue(type: FieldType): JsonValue {
    const id = buildId();
    switch (type) {
        case "text":
            return { kind: "text", id, text: "" };
        case "number":
            return { kind: "number", id, text: "0" };
        case "boolean":
            return { kind: "boolean", id, isTrue: false };
        case "null":
            return { kind: "null", id };
        case "group":
            return { kind: "group", id, fields: [] };
        case "list":
            return { kind: "list", id, items: [] };
        default:
            return type satisfies never;
    }
}
