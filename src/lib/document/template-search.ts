import type { JastriDocument } from "./document";
import { EVERY_ITEM } from "./shape";
import { buildEntryHomes, findContentHome, readHomeShape, writeHomeShape } from "./shape-home";
import type { Content, ShapeHome } from "./shape-home";
import { findOwnTemplate } from "./template";
import type { Template } from "./template";
import { attachItems } from "./template-edits";
import { findMissingNames } from "./template-match";
import type { Entry, ListValue, ObjectValue } from "./value";

/** Values that could follow a template. They share one place for settings, so they attach together. */
export interface TemplateMatch {
    /** Id that tells the match apart: of the list when all its items match, else of the first value. */
    readonly id: number;
    /** Number of values, at least 1. */
    readonly count: number;
    /** Whether the match is all items of a list, and not values of their own. */
    readonly isWholeList: boolean;
    /** Names of the fields that at least one value lacks. */
    readonly missingNames: readonly string[];
}

/** An object or list that fits the template. */
interface FittingValue {
    readonly id: number;
    readonly missingNames: readonly string[];
}

/** One place for settings, with the values there. */
interface SearchedPlace {
    readonly home: ShapeHome;
    /** List of the items. Undefined for the place of a field. */
    readonly list?: { readonly id: number; readonly homeKey: string };
    readonly fitting: FittingValue[];
    hasMisfit: boolean;
}

/** A match, with what is needed to attach it. */
interface FoundMatch extends TemplateMatch {
    readonly place: SearchedPlace;
    readonly valueIds: readonly number[];
}

/**
 * Objects and lists that fit a template and follow none, in the whole file. The root and the values inside a match are
 * not looked at.
 *
 * @param content - Values and settings.
 * @param template - Template to look for.
 * @returns Matches in file order. Values that share their settings are one match, and none when one of them does not
 * fit. The items of a list of one type that do not all fit are one match each.
 */
export function findTemplateMatches(content: Content, template: Template): readonly TemplateMatch[] {
    return findMatches(content, template);
}

/**
 * Document with matches of a template attached to it. The settings of the template replace their own. No value changes.
 * It is made in short steps, so the caller can show progress or stop.
 *
 * @param document - Document to edit.
 * @param template - Template of the document to follow.
 * @param matchIds - Ids of the matches to attach, from `findTemplateMatches`.
 * @returns Generator that gives the number of values attached so far after each step, and the new document at the end.
 * That is the same document without a match to attach.
 */
export function* attachMatches(
    document: JastriDocument,
    template: Template,
    matchIds: ReadonlySet<number>,
): Generator<number, JastriDocument> {
    const matches = findMatches(document, template).filter(({ id }) => matchIds.has(id));
    const lists = new Map<string, { listId: number; itemIds: Set<number> }>(); // by the home of the settings
    let edited = document;
    let attachedCount = 0;
    for (const { place, valueIds } of matches) {
        if (place.list === undefined) {
            edited = writeHomeShape(edited, place.home, { templateKey: template.key });
            attachedCount += valueIds.length;
            yield attachedCount;
            continue;
        }
        const { id: listId, homeKey } = place.list;
        const list = lists.get(homeKey) ?? { listId, itemIds: new Set() };
        lists.set(homeKey, list);
        for (const id of valueIds) {
            list.itemIds.add(id);
        }
    }
    // after the fields, a list that becomes mixed moves the settings of the fields in it
    // whole file once per list, slow for thousands of lists. See the backlog in FEATURES.md
    for (const { listId, itemIds } of lists.values()) {
        edited = attachItems(edited, listId, itemIds, template);
        attachedCount += itemIds.size;
        yield attachedCount;
    }
    return edited;
}

function findMatches({ root, schema }: Content, template: Template): FoundMatch[] {
    if (root.kind !== "object" && root.kind !== "list") {
        return [];
    }
    const places = new Map<string, SearchedPlace>();
    addPlaces(root, { place: [], base: root }, schema, template, places);
    return [...places.values()].flatMap((place): FoundMatch[] => {
        const { home, list, fitting, hasMisfit } = place;
        if (fitting.length === 0) {
            return [];
        }
        const isTypedList = list !== undefined && home.mixedItem === undefined;
        if (!hasMisfit) {
            const id = isTypedList ? list.id : fitting[0].id;
            const missingNames = [...new Set(fitting.flatMap((value) => value.missingNames))];
            const valueIds = fitting.map((value) => value.id);
            return [{ id, count: fitting.length, isWholeList: isTypedList, missingNames, place, valueIds }];
        }
        if (!isTypedList) {
            return []; // the ones that do not fit would follow too
        }
        return fitting.map(({ id, missingNames }) => {
            return { id, count: 1, isWholeList: false, missingNames, place, valueIds: [id] };
        });
    });
}

function addPlaces(
    container: ObjectValue | ListValue,
    home: ShapeHome,
    schema: Content["schema"],
    template: Template,
    places: Map<string, SearchedPlace>,
): void {
    const entries: readonly Entry[] = container.kind === "object" ? container.fields : container.items;
    if (entries.every(({ value }) => value.kind !== "object" && value.kind !== "list")) {
        return;
    }
    const contentHome = findContentHome(schema, home, container);
    const findHome = buildEntryHomes(schema, contentHome, container);
    const list = container.kind === "list" ? { id: container.id, homeKey: buildHomeKey(contentHome) } : undefined;
    for (const entry of entries) {
        const { value } = entry;
        const isContainer = value.kind === "object" || value.kind === "list";
        if (!isContainer && (list === undefined || value.kind === "null")) {
            continue;
        }
        const entryHome = findHome(entry);
        const isTemplateItem = entryHome.templateKey !== undefined && entryHome.place.length === 0;
        const isFollowing = findOwnTemplate(schema.templates, readHomeShape(schema, entryHome), value) !== undefined;
        const missingNames = isTemplateItem || isFollowing ? null : findMissingNames(value, template, schema.templates);
        if (!isTemplateItem && !isFollowing) {
            const key = buildHomeKey(entryHome);
            const place = places.get(key) ?? { home: entryHome, list, fitting: [], hasMisfit: false };
            places.set(key, place);
            if (missingNames === null) {
                place.hasMisfit = true;
            } else {
                place.fitting.push({ id: value.id, missingNames });
            }
        }
        if (isContainer && missingNames === null) {
            addPlaces(value, entryHome, schema, template, places);
        }
    }
}

// text that is the same for values that share their settings
function buildHomeKey({ templateKey, mixedItem, place }: ShapeHome): string {
    const steps = place.map((step) => (step === EVERY_ITEM ? 0 : step)); // no key is a number
    return JSON.stringify([templateKey ?? null, mixedItem?.id ?? null, ...steps]);
}
