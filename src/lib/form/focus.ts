import { tick } from "svelte";
import type { JsonValue } from "../document/value";

/**
 * Focus the first element on screen among some ids, once the page is up to date. The text of a box is selected, as Tab
 * does.
 *
 * @param ids - Ids of elements, best first.
 */
export async function focusFirst(...ids: string[]): Promise<void> {
    await tick();
    const elements = ids.map((id) => document.getElementById(id));
    const element = elements.find((candidate) => candidate !== null);
    element?.focus();
    if (element instanceof HTMLInputElement) {
        element.select();
    }
}

/**
 * Focus the box of a value, or its row when it has no box.
 *
 * @param valueId - Id of the value.
 */
export async function focusValue(valueId: number): Promise<void> {
    await focusFirst(`value-${valueId}`, `heading-${valueId}`, `row-${valueId}`); // a null has no box
}

/**
 * Focus the place where the user goes on after adding a value. For a null, and in a new object or list, that is the Add
 * button.
 *
 * @param value - The new value.
 * @param containerId - Id of the object or list that holds it.
 * @param startId - Id of the value to fill in first. The new value itself by default.
 */
export async function focusNewValue(value: JsonValue, containerId: number, startId = value.id): Promise<void> {
    const isEmpty =
        (value.kind === "object" && value.fields.length === 0) || (value.kind === "list" && value.items.length === 0);
    if (isEmpty) {
        await focusFirst(`add-${value.id}`);
        return;
    }
    if (value.kind === "null") {
        await focusFirst(`add-${containerId}`, `row-${value.id}`); // no Add button in a locked object
        return;
    }
    await focusValue(startId);
}
