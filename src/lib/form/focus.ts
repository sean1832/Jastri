import { tick } from "svelte";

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
