import type { Shape } from "../document/shape";
import type { JsonValue, ListValue } from "../document/value";
import type { FieldType } from "./field-types";
import type { ItemType } from "./item-type";

/** A type that the user picked for one value. */
export interface ValueConversion {
    readonly kind: "value";
    readonly value: JsonValue;
    /** Settings of the value. */
    readonly shape: Shape;
    readonly type: FieldType;
}

/** An item type that the user picked for a list. */
export interface ListConversion {
    readonly kind: "list";
    readonly list: ListValue;
    /** Item type before. Undefined for a list that had none yet. */
    readonly oldType: ItemType | undefined;
    readonly itemType: ItemType;
}

/** An item that has to take the type of its list. */
export interface ItemConversion {
    readonly kind: "item";
    readonly value: JsonValue;
    readonly itemType: Exclude<ItemType, "mixed">;
}

/** A change of type, which asks first when it loses data. */
export type Conversion = ValueConversion | ListConversion | ItemConversion;
