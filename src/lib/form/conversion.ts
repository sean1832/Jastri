import type { Shape } from "../document/shape";
import type { JsonValue } from "../document/value";
import type { FieldType } from "./field-types";
import type { ItemType } from "./item-type";

/** A list whose items all have one type. */
export interface TypedList {
    readonly id: number;
    readonly itemType: ItemType;
}

/** A type that the user picked for a value. */
export interface Conversion {
    readonly value: JsonValue;
    /** Settings of the value. */
    readonly shape: Shape;
    readonly type: FieldType;
    /** Type of the items, for a list. Undefined for a list that keeps its own. */
    readonly itemType?: ItemType;
    /** List of one type that holds the value, when the new type differs from it. */
    readonly list?: TypedList;
    /** Opens the settings form of the value. */
    readonly onOpenSettings: () => void;
}
