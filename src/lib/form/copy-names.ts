import type { Entry, JsonValue } from "../document/value";
import { buildLabel } from "./entry-labels";

/** What a copy of a template is called, and where it is. */
export interface CopyName {
    readonly label: string;
    /** Names of the objects and lists around it, such as "menu > dishes". Empty at the top of the file. */
    readonly location: string;
}

/**
 * Names of the copies of a template.
 *
 * @param root - Root of the document.
 * @param copyIds - Ids of the copies.
 * @param templateName - Name of the template, for a numbered item. "Item" by default.
 * @returns Names by the id of the copy.
 */
export function findCopyNames(
    root: JsonValue,
    copyIds: ReadonlySet<number>,
    templateName?: string,
): ReadonlyMap<number, CopyName> {
    const names = new Map<number, CopyName>();
    addNames(root, "", copyIds, templateName, names);
    return names;
}

function addNames(
    value: JsonValue,
    location: string,
    copyIds: ReadonlySet<number>,
    templateName: string | undefined,
    names: Map<number, CopyName>,
): void {
    if (value.kind !== "object" && value.kind !== "list") {
        return;
    }
    const entries: readonly Entry[] = value.kind === "object" ? value.fields : value.items;
    for (const [index, entry] of entries.entries()) {
        const { id, kind } = entry.value;
        if (kind !== "object" && kind !== "list") {
            continue;
        }
        const isCopy = copyIds.has(id);
        const label = buildLabel(entry, index, isCopy ? templateName : undefined);
        if (isCopy) {
            names.set(id, { label, location });
        }
        addNames(entry.value, location === "" ? label : `${location} > ${label}`, copyIds, templateName, names);
    }
}
