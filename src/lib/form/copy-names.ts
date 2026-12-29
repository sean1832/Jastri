import { buildEntryHomes, findContentHome, readHomeShape } from "../document/shape-home";
import type { Content, ShapeHome } from "../document/shape-home";
import type { Schema } from "../document/schema";
import type { Entry, JsonValue } from "../document/value";
import { buildLabel } from "./entry-labels";

/** What a copy of a template is called, and where it is. */
export interface CopyName {
    readonly label: string;
    /** Names of the groups and lists around it, such as "menu > dishes". Empty at the top of the file. */
    readonly location: string;
}

/**
 * Names of the copies of a template.
 *
 * @param content - Values and settings.
 * @param copyIds - Ids of the copies.
 * @param templateName - Name of the template, for a numbered item. "Item" by default.
 * @returns Names by the id of the copy.
 */
export function findCopyNames(
    { root, schema }: Content,
    copyIds: ReadonlySet<number>,
    templateName?: string,
): ReadonlyMap<number, CopyName> {
    const names = new Map<number, CopyName>();
    addNames(root, { place: [], base: root }, "", { schema, copyIds, templateName }, names);
    return names;
}

interface CopySearch {
    readonly schema: Schema;
    readonly copyIds: ReadonlySet<number>;
    readonly templateName?: string;
}

function addNames(
    value: JsonValue,
    home: ShapeHome,
    location: string,
    search: CopySearch,
    names: Map<number, CopyName>,
): void {
    if (value.kind !== "group" && value.kind !== "list") {
        return;
    }
    const { schema, copyIds, templateName } = search;
    const findHome = buildEntryHomes(schema, findContentHome(schema, home, value), value);
    const entries: readonly Entry[] = value.kind === "group" ? value.fields : value.items;
    for (const [index, entry] of entries.entries()) {
        const { id, kind } = entry.value;
        if (kind !== "group" && kind !== "list") {
            continue;
        }
        const isCopy = copyIds.has(id);
        const entryHome = findHome(entry);
        const ownLabel = "key" in entry ? readHomeShape(schema, entryHome).label : undefined;
        const label = ownLabel ?? buildLabel(entry, index, isCopy ? templateName : undefined);
        if (isCopy) {
            names.set(id, { label, location });
        }
        addNames(entry.value, entryHome, location === "" ? label : `${location} > ${label}`, search, names);
    }
}
