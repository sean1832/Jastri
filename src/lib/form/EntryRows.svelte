<script lang="ts">
    import { onMount, tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import { findRepeatedIds } from "../document/checks";
    import { applyClipSettings, splitClip } from "../document/clip";
    import type { Clip } from "../document/clip";
    import type { JastriDocument } from "../document/document";
    import { addFields, addItems, copyShape, moveEntry, removeEntry } from "../document/edits";
    import type { Edit } from "../document/edits";
    import { addFieldToTemplate, findExtraFields, updateTemplate } from "../document/extra-fields";
    import { keepItemKind, takesPastedItem } from "../document/lock";
    import { addMissingField } from "../document/missing-fields";
    import { EMPTY_SHAPE, dropFieldSettings } from "../document/shape";
    import type { Shape } from "../document/shape";
    import { makeMixedList } from "../document/shape-home";
    import { findItemTemplate } from "../document/template";
    import type { Template } from "../document/template";
    import { linkCopy } from "../document/template-edits";
    import { copyValue } from "../document/value";
    import type { Entry, Field, GroupValue, JsonValue, ListValue } from "../document/value";
    import AddButton from "./AddButton.svelte";
    import type { Conversion } from "./conversion";
    import EmptyNote from "./EmptyNote.svelte";
    import { buildLabel, buildSummary } from "./entry-labels";
    import {
        findCopiesLabel,
        findEntryTemplate,
        findEntryTemplateGroup,
        findFieldSettings,
        findLinkedTemplate,
        findTypeName,
        findTypeProblem,
        findUpdateLabel,
        isExtraField,
        resolveEntryShape,
    } from "./entry-settings";
    import EntryRows from "./EntryRows.svelte"; // groups and lists nest
    import { buildNewName, buildNewNames } from "./field-name";
    import { buildFirstValue, getFieldType, setFieldType } from "./field-types";
    import type { FieldType } from "./field-types";
    import { getItemType, setItemType } from "./item-type";
    import type { ItemType } from "./item-type";
    import { focusFirst } from "./focus";
    import HeadingRow from "./HeadingRow.svelte";
    import { showLockMessage } from "./lock-message";
    import { buildGroupRows, isOffered } from "./missing-rows";
    import MissingRow from "./MissingRow.svelte";
    import NameBox from "./NameBox.svelte";
    import type { RowClipboard } from "./row-clipboard";
    import { buildRowPopups } from "./row-popup.svelte";
    import { findRowCommand } from "./row-shortcuts";
    import RowButtons from "./RowButtons.svelte";
    import RowPopups from "./RowPopups.svelte";
    import { ShownRows } from "./shown-rows.svelte";
    import type { RowRange } from "./shown-rows.svelte";
    import { buildItemTypeItems } from "./type-items";
    import ValueRow from "./ValueRow.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Group or list whose fields or items are shown. */
        container: GroupValue | ListValue;
        /** Settings of the group or list. */
        shape: Shape;
        /** Whether other values share the settings of the group or list, as in a list of one type. */
        isShared: boolean;
        /** Group of a template that stands for the shown group. Undefined for one that follows none and for a list. */
        templateGroup?: GroupValue;
        /** Name of the template that holds that group. */
        templateName?: string;
        /** Whether the group or list is the root, which has no row of its own. */
        isRoot?: boolean;
        /** Whether the rows are the default values of a template. */
        isDefault: boolean;
        /** Whether the structure is locked. Fields then stay as they are, items come and go. */
        isLocked: boolean;
        /** Templates of the file. */
        templates: readonly Template[];
        /** Settings of the items of mixed lists, by the id of the item. */
        itemShapes: ReadonlyMap<number, Shape>;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Ids of the groups and lists with a problem inside. */
        problemHolderIds: ReadonlySet<number>;
        /** Cut, copy, and paste for the rows. */
        clipboard: RowClipboard;
        onSelect: (id: number) => void;
        onConvert: (conversion: Conversion) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives an edit that adds extra fields to their template, and the ids of the values in them. */
        onExtendTemplate: (edit: Edit, valueIds: readonly number[]) => void;
        /** Receives the id of a value, to edit its field in every copy of the template. */
        onEditCopies: (id: number) => void;
        /** Receives the id of the value whose settings to show. */
        onOpenSettings: (id: number) => void;
        /** Receives the key of the template to show. */
        onOpenTemplate: (key: string) => void;
        /** Receives the id of a value once its field got its name, or was removed. Several for fields that were pasted at once. */
        onFieldsSettled: (ids: readonly number[]) => void;
    }

    /** A field without its own name yet, or an item the user has not left yet. */
    interface NewEntry {
        readonly value: JsonValue; // as added
        readonly isFilled: boolean; // a copy or pasted
        readonly visit: number;
        readonly documentBefore: JastriDocument;
    }

    let {
        container,
        shape,
        isShared,
        templateGroup,
        templateName,
        isRoot = false,
        isDefault,
        isLocked,
        templates,
        itemShapes,
        openIds,
        selectedId,
        problemHolderIds,
        clipboard,
        onSelect,
        onConvert,
        onEdit,
        onExtendTemplate,
        onEditCopies,
        onOpenSettings,
        onOpenTemplate,
        onFieldsSettled,
    }: Props = $props();

    let namingId = $state<number | null>(null); // group or list whose name is a box
    let newEntry = $state.raw<NewEntry | null>(null);

    const popups = buildRowPopups();
    const shownRows = new ShownRows(() => entries.length);

    const isList = $derived(container.kind === "list");
    const itemTemplate = $derived(isList ? findItemTemplate(templates, shape) : undefined);
    // undefined for a group
    const listType = $derived(container.kind === "list" ? getItemType(container, shape, templates) : undefined);
    const isTypedList = $derived(listType !== undefined && listType !== "mixed");
    const isFixed = $derived(isLocked && !isList);
    const takesEntries = $derived(!isLocked || isTypedList);
    const isEntryShared = $derived(isList ? listType !== "mixed" : isShared);
    const holder = $derived({
        container,
        shape,
        listType,
        itemTemplate,
        templateGroup,
        templateName,
        templates,
        itemShapes,
    });
    const entries: readonly Entry[] = $derived(container.kind === "group" ? container.fields : container.items);

    const repeatedIds = $derived(findRepeatedIds(container));

    const missingDrafts = new WeakMap<Field, Field>();
    // a very long group shows the fields it lacks together with its last rows
    const groupRows = $derived.by(() => {
        if (container.kind !== "group" || templateGroup === undefined || shownRows.hiddenCount > 0) {
            return undefined;
        }
        return buildGroupRows(container, templateGroup, missingDrafts);
    });
    const rows = $derived(groupRows?.entries ?? shownRows.findShown(entries));

    onMount(() => {
        if (isDefault && isList) {
            return; // a list in a template starts empty
        }
        const { id } = container;
        clipboard.openRows.set(id, {
            takesPaste: () => takesEntries,
            paste: (index, clip) => void paste(index, clip),
            remove: (valueId) => void remove(findIndex(valueId)),
            reveal: (valueId) => shownRows.reveal(findIndex(valueId)),
            findMissingId: (key) => {
                const row = groupRows?.entries.find((entry) => "key" in entry && entry.key === key && isMissing(entry));
                return row?.value.id;
            },
        });
        return () => clipboard.openRows.delete(id);
    });

    // the new entry was undone
    $effect.pre(() => {
        if (newEntry !== null && findIndex(newEntry.value.id) === -1) {
            newEntry = null;
        }
    });

    const rootItemTypes = $derived.by(() => {
        if (!isRoot || isLocked || listType === undefined) {
            return undefined;
        }
        return buildItemTypeItems(container, shape, templates, false, (itemType) => {
            onConvert({ value: container, shape, type: "list", itemType });
        });
    });

    function findIndex(id: number): number {
        return entries.findIndex((entry) => entry.value.id === id);
    }

    function isMissing(entry: Entry): boolean {
        return groupRows?.missingIds.has(entry.value.id) ?? false;
    }

    function getLabel(entry: Entry, index: number): string {
        return buildLabel(entry, index, itemTemplate?.name);
    }

    function getSummary(entry: Entry, value: GroupValue | ListValue): string {
        return buildSummary(value, isList, findItemTemplate(templates, resolveEntryShape(holder, entry))?.name);
    }

    // a blank in a template is for the user to fill in later, so it is no problem there
    function findBoxShape(entry: Entry): Shape {
        const entryShape = resolveEntryShape(holder, entry);
        return isDefault ? dropFieldSettings(entryShape) : entryShape;
    }

    function findEntryType(entry: Entry): FieldType {
        return getFieldType(entry.value, resolveEntryShape(holder, entry));
    }

    function isNullRow(value: JsonValue): boolean {
        return findEntryType(entries[findIndex(value.id)]) === "null";
    }

    // below an open group or list is inside it
    function canPasteBelow(entry: Entry): boolean {
        const { value } = entry;
        const isInside = (value.kind === "group" || value.kind === "list") && openIds.has(value.id);
        if (!isLocked || !isInside) {
            return takesEntries;
        }
        return value.kind === "list" && getItemType(value, resolveEntryShape(holder, entry), templates) !== "mixed";
    }

    function toggleTypeMenu(id: number): void {
        if (isLocked) {
            showLockMessage();
            return;
        }
        popups.typeMenu.toggle(id);
    }

    function convert(entry: Entry, type: FieldType, itemType?: ItemType): void {
        const { value } = entry;
        onConvert({
            value,
            shape: resolveEntryShape(holder, entry),
            type,
            itemType,
            list: listType !== undefined && isLeavingType(type) ? { id: container.id, itemType: listType } : undefined,
        });
    }

    // whether an item of the type makes a list of one type mixed
    function isLeavingType(type: FieldType): boolean {
        const itemType = itemTemplate?.value.kind ?? listType;
        return isTypedList && type !== "null" && type !== itemType;
    }

    function toggle(id: number): void {
        if (openIds.has(id)) {
            openIds.delete(id);
            return;
        }
        openIds.add(id);
    }

    async function openName(id: number): Promise<void> {
        if (isList) {
            return; // items have no name
        }
        if (isFixed) {
            showLockMessage();
            return;
        }
        namingId = id;
        await tick();
        const box = document.getElementById(`name-${id}`);
        if (box instanceof HTMLInputElement) {
            box.focus();
            box.select();
        }
    }

    // on to the value, or to the heading of a group or list
    async function leaveName(id: number): Promise<void> {
        const newValue = newEntry?.value.id === id ? newEntry.value : null;
        namingId = null;
        newEntry = null;
        if (newValue === null) {
            await focusValue(id);
            return;
        }
        await focusNewValue(newValue);
        openMissingOptions(id);
    }

    function openMissingOptions(id: number): void {
        const entry = entries[findIndex(id)];
        if (isLocked) {
            return;
        }
        if (findEntryType(entry) === "choice" && resolveEntryShape(holder, entry).options === undefined) {
            onOpenSettings(id); // nothing to choose from yet
        }
    }

    function add(type: FieldType | Template, itemType?: ItemType): void {
        if (typeof type !== "string") {
            const copy = copyValue(type.value);
            append(copy, (document) => linkCopy(document, copy.id, type));
            return;
        }
        const value = buildFirstValue(type);
        const lastEntry = listType === "mixed" ? entries.at(-1) : undefined;
        const isSameAsLast =
            lastEntry !== undefined &&
            findEntryType(lastEntry) === type &&
            findEntryTemplate(holder, lastEntry) === undefined;
        append(value, (document) => {
            if (itemType !== undefined) {
                return setItemType(document, value.id, itemType);
            }
            if (isSameAsLast) {
                return copyShape(document, lastEntry.value.id, value.id);
            }
            const list = isLeavingType(type) ? makeMixedList(document, container.id) : document;
            return setFieldType(list, value.id, type);
        });
    }

    function append(value: JsonValue, setSettings: Edit): void {
        if (value.kind === "group" || value.kind === "list") {
            openIds.add(value.id);
        }
        const newName = container.kind === "group" ? buildNewName(container) : "";
        insert(entries.length, value, newName, false, setSettings);
    }

    function duplicate(index: number): void {
        const entry = entries[index];
        const value = copyValue(entry.value);
        if (openIds.has(entry.value.id)) {
            openIds.add(value.id);
        }
        const newName = container.kind === "group" && "key" in entry ? buildNewName(container, entry.key) : "";
        insert(index + 1, value, newName, true, (document) => copyShape(document, entry.value.id, value.id));
    }

    // selects the last new row, closed and with no name box, so Ctrl+V again pastes below it
    async function paste(index: number, clip: Clip): Promise<void> {
        const clips = splitClip(clip, container.kind);
        if (isLocked && !clips.every(({ value }) => takesPasted(value))) {
            showLockMessage();
            await focusFirst(`row-${selectedId}`, `add-${container.id}`);
            return;
        }
        const keys = clips.map(({ key }) => key ?? "new_field");
        const names = container.kind === "group" ? buildNewNames(container, keys) : keys;
        const newFields = clips.map(({ value }, place): Field => ({ key: names[place], value: copyValue(value) }));
        const setSettings = (document: JastriDocument): JastriDocument => {
            if (isLocked) {
                return document; // settings do not change
            }
            return newFields.reduce(
                (edited, { value }, place) => applyClipSettings(edited, value.id, clips[place]),
                document,
            );
        };
        shownRows.makeRoom(index, newFields.length);
        onEdit(buildAddition(index, newFields, setSettings), buildVisit());
        const ids = newFields.map(({ value }) => value.id);
        await focusFirst(`row-${ids.at(-1)}`, `row-${ids[0]}`); // not all of very many show
        if (!isList) {
            onFieldsSettled(ids);
        }
    }

    function takesPasted(value: JsonValue): boolean {
        return container.kind === "list" && takesPastedItem(value, container, shape, templates);
    }

    // an item has no name
    function buildAddition(index: number, newFields: readonly Field[], setSettings: Edit): Edit {
        const { id } = container;
        return (document) => {
            if (!isList) {
                return setSettings(addFields(document, id, index, newFields));
            }
            const values = newFields.map(({ value }) => value);
            return setSettings(addItems(document, id, index, values));
        };
    }

    function insert(index: number, value: JsonValue, name: string, isFilled: boolean, setSettings: Edit): void {
        const visit = buildVisit();
        const addition = buildAddition(index, [{ key: name, value }], setSettings);
        shownRows.makeRoom(index);
        onEdit((document) => {
            newEntry = { value, isFilled, visit, documentBefore: document };
            return addition(document);
        }, visit);
        if (isList) {
            void startItem(value);
            return;
        }
        void openName(value.id);
    }

    // an edit of a value that is not in the document yet adds it
    function fillMissing(entry: Entry, edit: Edit, visit?: number): void {
        const group = templateGroup;
        if (group === undefined || !("key" in entry)) {
            return;
        }
        onEdit((document) => edit(addMissingField(document, container.id, group, entry)), visit);
    }

    async function addMissing(entry: Entry): Promise<void> {
        const { value } = entry;
        openIds.add(value.id);
        fillMissing(entry, (document) => document);
        await focusNewValue(value);
    }

    // the options of a choice belong to a value of the document
    async function openEntrySettings(entry: Entry): Promise<void> {
        if (isMissing(entry)) {
            fillMissing(entry, (document) => document);
            await tick();
        }
        onOpenSettings(entry.value.id);
    }

    async function startItem(value: JsonValue): Promise<void> {
        await focusNewValue(value);
        openMissingOptions(value.id);
    }

    async function cancelName(id: number): Promise<void> {
        if (newEntry?.value.id === id) {
            await cancelNewEntry();
            return;
        }
        namingId = null;
        await focusFirst(`row-${id}`);
    }

    // leaves no undo step behind
    async function cancelNewEntry(): Promise<void> {
        if (newEntry === null) {
            return;
        }
        const { visit, documentBefore } = newEntry;
        namingId = null;
        newEntry = null;
        onEdit(() => documentBefore, visit);
        await focusFirst(`add-${container.id}`);
    }

    async function move(index: number, step: -1 | 1): Promise<void> {
        if (isFixed) {
            showLockMessage();
            return;
        }
        const target = index + step;
        if (target < 0 || target >= entries.length) {
            return;
        }
        shownRows.follow(index, target);
        const { id } = entries[index].value;
        const focused = document.activeElement;
        onEdit((document) => moveEntry(document, id, target));
        await tick();
        if (focused instanceof HTMLElement) {
            focused.focus(); // a moved box loses the focus
        }
    }

    async function remove(index: number): Promise<void> {
        if (isFixed) {
            showLockMessage();
            return;
        }
        const { id } = entries[index].value;
        const neighbor = entries.at(index + 1) ?? entries[index - 1];
        onEdit((document) => {
            // a locked list without items could not get a type again
            return removeEntry(isLocked ? keepItemKind(document, container.id) : document, id);
        }, buildVisit());
        if (neighbor === undefined) {
            await focusFirst(`add-${container.id}`);
        } else {
            await focusFirst(`row-${neighbor.value.id}`);
        }
        if (!isList) {
            onFieldsSettled([id]);
        }
    }

    function extendTemplate(entry: Entry): void {
        const { value } = entry;
        const template = findEntryTemplate(holder, entry);
        if (value.kind !== "group" || template === undefined) {
            return;
        }
        const extraFields = findExtraFields(value, template, templates);
        onExtendTemplate(
            (document) => updateTemplate(document, value.id),
            extraFields.map(({ field }) => field.value.id),
        );
        void focusFirst(`row-${value.id}`); // the button is gone
    }

    function openLinkedTemplate(entry: Entry): void {
        const template = findLinkedTemplate(holder, entry);
        if (template !== undefined) {
            onOpenTemplate(template.key);
        }
    }

    function addToTemplate({ value: { id } }: Entry): void {
        onExtendTemplate((document) => addFieldToTemplate(document, id), [id]);
        void focusFirst(`row-${id}`);
    }

    // the Add button is next after a null, and in a new group or list
    async function focusNewValue(value: JsonValue): Promise<void> {
        const isEmpty =
            (value.kind === "group" && value.fields.length === 0) ||
            (value.kind === "list" && value.items.length === 0);
        if (isEmpty) {
            await focusFirst(`add-${value.id}`);
            return;
        }
        if (value.kind === "null") {
            await focusFirst(`add-${container.id}`, `row-${value.id}`); // no Add button in a locked group
            return;
        }
        const isFromTemplate = value.kind === "group" && newEntry?.value === value && !newEntry.isFilled;
        await focusValue(isFromTemplate ? value.fields[0].value.id : value.id);
    }

    async function focusValue(id: number): Promise<void> {
        await focusFirst(`value-${id}`, `heading-${id}`, `row-${id}`); // a null has no box
    }

    function endNaming(id: number): void {
        namingId = null;
        newEntry = null;
        onFieldsSettled([id]);
    }

    function endNewItem(event: FocusEvent, id: number): void {
        if (newEntry?.value.id === id && isList && document.activeElement !== event.target) {
            newEntry = null; // still active when only the window lost the focus
        }
    }

    // a missing field has a box, and nothing to rename, move, or remove
    function runMissingKey(event: KeyboardEvent, value: JsonValue): void {
        const { key, target: box, currentTarget: row } = event;
        if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        }
        if (box === row && (key === "Enter" || key === " " || key === "ArrowRight")) {
            event.preventDefault();
            void focusValue(value.id);
            return;
        }
        if (key === "Escape" && box !== row && row instanceof HTMLElement) {
            event.preventDefault();
            row.focus();
            return;
        }
        const isLast = rows.at(-1)?.value.id === value.id;
        if (key === "Enter" && isLast && box instanceof HTMLInputElement) {
            event.preventDefault();
            document.getElementById(`add-${container.id}`)?.focus();
        }
    }

    // F2 as in file lists, Alt+Up and Ctrl+. as in VS Code
    function runRowKey(event: KeyboardEvent, value: JsonValue): void {
        if (event.isComposing) {
            return;
        }
        const command = findRowCommand(event);
        if (command === null) {
            runValueKey(event, value);
            return;
        }
        event.preventDefault();
        switch (command) {
            case "rename":
                void openName(value.id);
                break;
            case "copyValue":
                clipboard.onCopyValue(value.id);
                break;
            case "openMenu":
                popups.menu.toggle(value.id);
                break;
            case "moveUp":
                void move(findIndex(value.id), -1);
                break;
            case "moveDown":
                void move(findIndex(value.id), 1);
                break;
            default:
                command satisfies never;
        }
    }

    function runValueKey(event: KeyboardEvent, value: JsonValue): void {
        const { key, target: box, currentTarget: row } = event;
        if (box === row && (key === "Enter" || key === " ")) {
            event.preventDefault();
            activate(event, value);
            return;
        }
        if (!(box instanceof HTMLElement)) {
            return;
        }
        const isOnRow = box === row || box.id === `heading-${value.id}`;
        if (isOnRow && (key === "ArrowLeft" || key === "ArrowRight")) {
            runSideArrow(event, value);
            return;
        }
        if (isOnRow && key === "Delete" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault();
            if (!event.repeat) {
                void remove(findIndex(value.id)); // a held key would clear the whole group
            }
            return;
        }
        const boxId = `value-${value.id}`;
        if (box.id !== boxId && !box.id.startsWith(`${boxId}-`)) {
            // a date and time has two boxes
            return;
        }
        const isNewItem = isList && newEntry?.value.id === value.id && !newEntry.isFilled;
        const isBlankItem = isNewItem && isBlank(value, newEntry?.value);
        if (key === "Escape" && isBlankItem) {
            event.preventDefault();
            void cancelNewEntry();
            return;
        }
        if (key === "Escape" && row instanceof HTMLElement) {
            event.preventDefault();
            row.focus(); // out of the box, the arrow keys then move between rows
            return;
        }
        const isLast = entries.at(-1)?.value.id === value.id && rows.at(-1)?.value.id === value.id;
        if (key !== "Enter" || !isLast || !(box instanceof HTMLInputElement)) {
            return;
        }
        event.preventDefault();
        const isUnfinished = value.kind === "number" && box.value !== value.text;
        if (event.repeat || isUnfinished) {
            return;
        }
        continueAfter(value, isBlankItem);
    }

    // left to the name, right to the content
    function runSideArrow(event: KeyboardEvent, value: JsonValue): void {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        }
        event.preventDefault();
        if (event.key === "ArrowLeft") {
            void openName(value.id);
            return;
        }
        if (value.kind === "group" || value.kind === "list") {
            openIds.add(value.id);
            return;
        }
        if (isNullRow(value)) {
            toggleTypeMenu(value.id);
            return;
        }
        void focusValue(value.id);
    }

    // opens or closes a group or list, goes into the box of a primitive value, offers types for a null
    function activate(event: KeyboardEvent, value: JsonValue): void {
        if (event.repeat) {
            return;
        }
        if (value.kind === "group" || value.kind === "list") {
            toggle(value.id);
            return;
        }
        if (isNullRow(value)) {
            toggleTypeMenu(value.id);
            return;
        }
        void focusValue(value.id);
    }

    // a list gets the next item, a group goes on to its Add button
    function continueAfter(value: JsonValue, isBlankItem: boolean): void {
        if (!isList) {
            document.getElementById(`add-${container.id}`)?.focus();
            return;
        }
        if (isBlankItem && value.kind !== "boolean") {
            void cancelNewEntry(); // ends the run, an unchecked box is an answer though
            return;
        }
        const type = findEntryType(entries[findIndex(value.id)]);
        if (!takesEntries || (isLocked && isLeavingType(type))) {
            return;
        }
        add(type === "null" ? "number" : type); // only a cleared number is a null with a box
    }

    // untouched, or typed in and cleared again
    function isBlank(value: JsonValue, firstValue?: JsonValue): boolean {
        return value === firstValue || value.kind === "null" || (value.kind === "text" && value.text === "");
    }
</script>

<!-- keeps the boxes as wide as those of the other rows -->
{#snippet noButtons()}
    <div class="w-13"></div>
{/snippet}

{#snippet showMore(gap: RowRange | null)}
    {#if gap !== null}
        <button
            type="button"
            class="text-link hover:bg-accent -mx-3.5 h-8 cursor-pointer rounded-sm px-3.5"
            data-stop
            onclick={() => shownRows.showMore(gap)}
        >
            Show more ({gap.end - gap.start} left)
        </button>
    {/if}
{/snippet}

{#each rows as entry, place (entry.value.id)}
    {#snippet nameBox()}
        {#if container.kind === "group" && "key" in entry}
            <NameBox
                field={entry}
                group={container}
                isRepeated={repeatedIds.has(entry.value.id)}
                {onEdit}
                addVisit={newEntry?.value.id === entry.value.id ? newEntry.visit : undefined}
                onDone={() => void leaveName(entry.value.id)}
                onCancel={() => void cancelName(entry.value.id)}
                onLeave={() => endNaming(entry.value.id)}
            />
        {/if}
    {/snippet}

    {#snippet rowButtons()}
        <RowButtons
            valueId={entry.value.id}
            rowLabel={getLabel(entry, shownRows.toIndex(place))}
            type={findEntryType(entry)}
            typeName={findTypeName(holder, entry)}
            problem={findTypeProblem(holder, entry, shownRows.toIndex(place))}
            updateLabel={isLocked ? undefined : findUpdateLabel(holder, entry)}
            {isLocked}
            isTypeMenuOpen={popups.typeMenu.isOpen(entry.value.id)}
            isMenuOpen={popups.menu.isOpen(entry.value.id)}
            onUpdateTemplate={() => extendTemplate(entry)}
            onToggleTypeMenu={() => toggleTypeMenu(entry.value.id)}
            onToggleMenu={() => popups.menu.toggle(entry.value.id)}
        />
    {/snippet}

    {@render showMore(shownRows.findGap(place))}

    {#if isMissing(entry) && isOffered(entry.value)}
        <MissingRow
            valueId={entry.value.id}
            name={getLabel(entry, shownRows.toIndex(place))}
            description={findFieldSettings(holder, entry).description}
            isRequired={!isDefault && findFieldSettings(holder, entry).isRequired}
            groupId={container.id}
            onAdd={() => void addMissing(entry)}
        />
    {:else if entry.value.kind === "group" || entry.value.kind === "list"}
        <section>
            <HeadingRow
                valueId={entry.value.id}
                label={getLabel(entry, shownRows.toIndex(place))}
                description={findFieldSettings(holder, entry).description}
                summary={getSummary(entry, entry.value)}
                templateName={findEntryTemplate(holder, entry)?.name}
                onOpenTemplate={() => openLinkedTemplate(entry)}
                isItem={isList}
                isExtra={isExtraField(holder, entry)}
                isRepeated={repeatedIds.has(entry.value.id)}
                {isLocked}
                hasInnerProblem={problemHolderIds.has(entry.value.id)}
                isOpen={openIds.has(entry.value.id)}
                isSelected={selectedId === entry.value.id}
                nameBox={namingId === entry.value.id && !isLocked ? nameBox : undefined}
                actions={rowButtons}
                onSelect={() => onSelect(entry.value.id)}
                onToggle={() => toggle(entry.value.id)}
                onRename={() => void openName(entry.value.id)}
                onkeydown={(event) => runRowKey(event, entry.value)}
            />
            {#if openIds.has(entry.value.id)}
                <!-- guide line under the chevron, 17px per level -->
                <div class="@container mb-3 ml-0.5 border-l pl-3.5">
                    <EntryRows
                        container={entry.value}
                        shape={resolveEntryShape(holder, entry)}
                        isShared={isEntryShared || findEntryTemplate(holder, entry) !== undefined}
                        templateGroup={findEntryTemplateGroup(holder, entry)}
                        templateName={findEntryTemplate(holder, entry)?.name ?? templateName}
                        {templates}
                        {itemShapes}
                        {openIds}
                        {selectedId}
                        {problemHolderIds}
                        {clipboard}
                        {onSelect}
                        {onConvert}
                        {onEdit}
                        {onExtendTemplate}
                        {onEditCopies}
                        {onOpenSettings}
                        {onOpenTemplate}
                        {onFieldsSettled}
                        {isDefault}
                        {isLocked}
                    />
                </div>
            {/if}
        </section>
    {:else}
        <div
            role="presentation"
            id={`row-${entry.value.id}`}
            class="outline-none"
            tabindex="-1"
            data-stop
            data-container={isMissing(entry) ? container.id : undefined}
            onfocusin={() => onSelect(entry.value.id)}
            onkeydown={(event) => (isMissing(entry) ? runMissingKey : runRowKey)(event, entry.value)}
            onfocusout={(event) => endNewItem(event, entry.value.id)}
        >
            <ValueRow
                label={getLabel(entry, shownRows.toIndex(place))}
                description={findFieldSettings(holder, entry).description}
                isItem={isList}
                value={entry.value}
                isMissing={isMissing(entry)}
                isExtra={isExtraField(holder, entry)}
                isRepeated={repeatedIds.has(entry.value.id)}
                {isLocked}
                type={findEntryType(entry)}
                shape={findBoxShape(entry)}
                isSelected={selectedId === entry.value.id}
                onEdit={isMissing(entry) ? (edit, visit) => fillMissing(entry, edit, visit) : onEdit}
                onOpenSettings={() => void openEntrySettings(entry)}
                addVisit={isList && newEntry?.value.id === entry.value.id ? newEntry.visit : undefined}
                nameBox={isList || isMissing(entry) || isLocked ? undefined : nameBox}
                actions={isMissing(entry) ? noButtons : rowButtons}
            />
        </div>
    {/if}
{/each}

{@render showMore(shownRows.findGap(rows.length))}

{#if isDefault && isList}
    {#if entries.length === 0}
        <EmptyNote containerId={container.id} text="Starts empty in a new copy" itemTypes={rootItemTypes} />
    {/if}
{:else if takesEntries}
    <AddButton
        {container}
        {shape}
        {templates}
        lastTemplate={entries.length === 0 ? undefined : findEntryTemplate(holder, entries[entries.length - 1])}
        lastShape={entries.length === 0 ? EMPTY_SHAPE : resolveEntryShape(holder, entries[entries.length - 1])}
        {isLocked}
        itemTypes={rootItemTypes}
        onOpenTemplate={isRoot && !isDefault && !isLocked ? onOpenTemplate : undefined}
        onAdd={add}
        onPaste={(clip) => void paste(entries.length, clip)}
        onAskForJson={clipboard.onAskForJson}
    />
{:else if rows.length === 0}
    <EmptyNote containerId={container.id} text={isList ? "No items" : "No fields"} />
{/if}

<RowPopups
    {popups}
    {entries}
    {templates}
    {isList}
    {isLocked}
    isShared={isEntryShared}
    isAsking={isTypedList}
    getDetails={(index) => ({
        label: getLabel(entries[index], index),
        type: findEntryType(entries[index]),
        shape: resolveEntryShape(holder, entries[index]),
        isFollowing: findEntryTemplate(holder, entries[index]) !== undefined,
        linkedTemplateName: findLinkedTemplate(holder, entries[index])?.name,
        canPaste: canPasteBelow(entries[index]),
        isExtra: isExtraField(holder, entries[index]),
        updateLabel: findUpdateLabel(holder, entries[index]),
        copiesLabel: findCopiesLabel(holder, entries[index]),
    })}
    {onEdit}
    onUpdateTemplate={extendTemplate}
    onAddToTemplate={addToTemplate}
    {onEditCopies}
    {onOpenSettings}
    onOpenTemplate={openLinkedTemplate}
    onRename={(id) => void openName(id)}
    onConvert={convert}
    {clipboard}
    onDuplicate={duplicate}
    onMove={(index, step) => void move(index, step)}
    onRemove={(index) => void remove(index)}
/>
