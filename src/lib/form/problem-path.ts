import { buildEntryHomes, findContentHome, readHomeShape } from "../document/shape-home";
import type { Content, ShapeHome } from "../document/shape-home";
import { findItemTemplate } from "../document/template";
import type { Entry, JsonValue } from "../document/value";
import { buildLabel } from "./entry-labels";

/**
 * Names of the groups and lists around a problem, as their rows show them.
 *
 * @param content - Values and settings that the problem was found in.
 * @param containerIds - Ids of the groups and lists, the root first.
 * @returns Path such as "dishes > Pie". Empty for a problem at the top of the file.
 */
export function buildProblemPath({ root, schema }: Content, containerIds: readonly number[]): string {
    const names: string[] = [];
    let container: JsonValue = root;
    let home: ShapeHome = { place: [], base: root };
    for (const id of containerIds.slice(1)) {
        if (container.kind !== "group" && container.kind !== "list") {
            break;
        }
        const contentHome = findContentHome(schema, home, container);
        const itemTemplate = findItemTemplate(schema.templates, readHomeShape(schema, contentHome));
        const entries: readonly Entry[] = container.kind === "group" ? container.fields : container.items;
        const index = entries.findIndex(({ value }) => value.id === id);
        if (index === -1) {
            break;
        }
        const entry = entries[index];
        names.push(buildLabel(entry, index, itemTemplate?.name));
        home = buildEntryHomes(schema, contentHome, container)(entry);
        container = entry.value;
    }
    return names.join(" > ");
}
