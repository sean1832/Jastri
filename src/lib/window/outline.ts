import { isPrimitive } from "../document/value";
import type { Entry, JsonValue, ListValue, ObjectValue } from "../document/value";
import type { Content } from "../document/shape-home";
import type { ValuePlace } from "../document/value-range";
import { findItemTemplate } from "../document/template";
import { buildLabel } from "../form/entry-labels";
import { resolveEntryShape } from "../form/entry-settings";
import type { EntryHolder } from "../form/entry-settings";
import { getItemType } from "../form/item-type";
import type { Shape } from "../document/shape";

/** Number of lines that an object or list shows at first, and adds with each "Show more". */
export const LINES_STEP = 200;

/** One object or list in the outline. */
export interface OutlineLine {
    readonly kind: "value";
    readonly place: ValuePlace;
    /** Same name as in the form. */
    readonly label: string;
    /** Number of items. Undefined for an object. */
    readonly itemCount?: number;
    /** Levels above it, 0 at the top. */
    readonly depth: number;
    /** Whether the lines inside it show. Undefined when it holds no object or list. */
    readonly isOpen?: boolean;
}

/** Line that stands for the objects and lists that do not show yet. */
export interface MoreLine {
    readonly kind: "more";
    /** Object or list that holds them. */
    readonly containerId: number;
    readonly hiddenCount: number;
    readonly depth: number;
}

/** What the user opened in the outline. */
export interface OutlineView {
    readonly openIds: ReadonlySet<number>;
    /** Number of lines to show, by the id of the object or list. The first step without one. */
    readonly lineCounts: ReadonlyMap<number, number>;
}

/**
 * Objects and lists of a file or of the page of a template, as lines of a tree.
 *
 * @param content - Values and settings.
 * @param view - What the user opened.
 * @returns Lines from top to bottom, without the root. None for a primitive root.
 */
export function buildOutline(content: Content, view: OutlineView): (OutlineLine | MoreLine)[] {
    const { root, schema } = content;
    return isPrimitive(root) ? [] : buildLines(root, schema.rootShape, [], content, view);
}

function buildLines(
    container: ObjectValue | ListValue,
    shape: Shape,
    outerIds: readonly number[],
    content: Content,
    view: OutlineView,
): (OutlineLine | MoreLine)[] {
    const { templates, itemShapes } = content.schema;
    const isList = container.kind === "list";
    const itemTemplate = isList ? findItemTemplate(templates, shape) : undefined;
    const listType = isList ? getItemType(container, shape, templates) : undefined;
    const holder: EntryHolder = { container, shape, listType, itemTemplate, templates, itemShapes };
    const containerIds = [...outerIds, container.id];
    const depth = outerIds.length;
    const lineCount = view.lineCounts.get(container.id) ?? LINES_STEP;

    const lines: (OutlineLine | MoreLine)[] = [];
    let innerCount = 0;
    for (const [index, entry] of getEntries(container).entries()) {
        const { value } = entry;
        if (isPrimitive(value)) {
            continue;
        }
        innerCount += 1;
        if (innerCount > lineCount) {
            continue; // only counted
        }
        const entryShape = resolveEntryShape(holder, entry);
        const canOpen = getEntries(value).some((inner) => !isPrimitive(inner.value));
        const isOpen = view.openIds.has(value.id);
        lines.push({
            kind: "value",
            place: { valueId: value.id, containerIds },
            label: buildLabel(entry, index, itemTemplate?.name, entryShape),
            itemCount: value.kind === "list" ? value.items.length : undefined,
            depth,
            isOpen: canOpen ? isOpen : undefined,
        });
        if (canOpen && isOpen) {
            lines.push(...buildLines(value, entryShape, containerIds, content, view));
        }
    }
    if (innerCount > lineCount) {
        lines.push({ kind: "more", containerId: container.id, hiddenCount: innerCount - lineCount, depth });
    }
    return lines;
}

/**
 * Ids on the way to a value.
 *
 * @param root - Value to look in.
 * @param valueId - Id of the value.
 * @returns Ids of the objects and lists around the value, the root first, then its own. Empty for an unknown id.
 */
export function findPathIds(root: JsonValue, valueId: number): readonly number[] {
    if (root.id === valueId) {
        return [valueId];
    }
    if (isPrimitive(root)) {
        return [];
    }
    for (const { value } of getEntries(root)) {
        const innerIds = findPathIds(value, valueId);
        if (innerIds.length > 0) {
            return [root.id, ...innerIds];
        }
    }
    return [];
}

function getEntries(container: ObjectValue | ListValue): readonly Entry[] {
    return container.kind === "object" ? container.fields : container.items;
}
