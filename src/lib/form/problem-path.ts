import type { FoundProblem } from "../document/problems";
import type { JsonValue } from "../document/value";

/**
 * Way to the object or item that has a problem. Items are counted from 0, as in code.
 *
 * @param root - Root of the file that the problem was found in.
 * @param problem - Problem with the ids of the objects and lists around it.
 * @returns Path such as "menu > dishes[4]". Empty for a field at the top of the file and for the root. A field is not
 * part of it, as the message names it.
 */
export function buildProblemPath(root: JsonValue, { containerIds, valueId }: FoundProblem): string {
    let path = "";
    let container = root;
    for (const id of [...containerIds.slice(1), valueId]) {
        if (container.kind === "list") {
            const index = container.items.findIndex(({ value }) => value.id === id);
            if (index === -1) {
                break;
            }
            path += `[${index}]`;
            container = container.items[index].value;
            continue;
        }
        const field = container.kind === "object" ? container.fields.find(({ value }) => value.id === id) : undefined;
        if (field === undefined || id === valueId) {
            break;
        }
        const key = field.key === "" ? '""' : field.key; // JSON allows an empty key
        path = path === "" ? key : `${path} > ${key}`;
        container = field.value;
    }
    return path;
}
