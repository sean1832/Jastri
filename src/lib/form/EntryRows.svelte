<script lang="ts">
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import { onMount, tick } from "svelte";
    import { toast } from "svelte-sonner";
    import type { SvelteSet } from "svelte/reactivity";
    import Menu from "../controls/Menu.svelte";
    import type { MenuGroups, MenuItem } from "../controls/MenuEntries.svelte";
    import { findRepeatedIds } from "../document/checks";
    import { splitClip } from "../document/clip";
    import type { Clip } from "../document/clip";
    import type { JastriDocument } from "../document/document";
    import { findValue, moveEntry, removeEntry, replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import { moveEntryInto } from "../document/entry-move";
    import { addFieldToTemplate, findExtraFields, updateTemplate } from "../document/extra-fields";
    import { fillIdentifiers } from "../document/identifiers";
    import { canStartItem, takesPastedItem } from "../document/lock";
    import { addMissingField, clearField, isRemembered } from "../document/missing-fields";
    import type { SearchQuery } from "../document/search";
    import { findFieldValue, findResultProblems } from "../document/results";
    import { dropFieldSettings } from "../document/shape";
    import type { Shape } from "../document/shape";
    import { makeMixedList } from "../document/shape-home";
    import { findItemTemplate } from "../document/template";
    import type { Template } from "../document/template";
    import type { Entry, Field, JsonValue, ListValue, ObjectValue } from "../document/value";
    import type { FindFieldValue } from "../formula/calculation";
    import AddButton from "./AddButton.svelte";
    import { applyAddition, buildAddition, buildDuplicate, buildPasted, findStartId } from "./addition";
    import type { Addition } from "./addition";
    import type { Conversion } from "./conversion";
    import EmptyNote from "./EmptyNote.svelte";
    import { buildLabel, buildSummary } from "./entry-labels";
    import {
        findEntryTemplate,
        findEntryTemplateObject,
        findEntryType,
        findFieldSettings,
        findInnerType,
        findLinkedTemplate,
        findSharedType,
        findTypeProblem,
        findUpdateLabel,
        hasTypeButton,
        isExtraField,
        resolveEntryShape,
    } from "./entry-settings";
    import EntryRows from "./EntryRows.svelte"; // objects and lists nest
    import { buildNewName } from "./field-name";
    import { isCleared } from "./field-types";
    import type { FieldType } from "./field-types";
    import type { RowSide } from "./insert-place";
    import { buildRefusal, fitClips } from "./item-fit";
    import { buildListName, convertItem, getItemType, getItemTypeName } from "./item-type";
    import type { ItemType } from "./item-type";
    import ItemTypeButton from "./ItemTypeButton.svelte";
    import { focusFirst, focusNewValue, focusValue } from "./focus";
    import HeadingRow from "./HeadingRow.svelte";
    import { showLockMessage } from "./lock-message";
    import { MissingRows, isOffered } from "./missing-rows";
    import MissingRow from "./MissingRow.svelte";
    import NameBox from "./NameBox.svelte";
    import type { ProblemMarks } from "./problem-marks";
    import type { RowClipboard } from "./row-clipboard";
    import { runMissingRowKey, runRowKey } from "./row-keys";
    import type { ShownSelection } from "./row-selection";
    import { buildRowPopups } from "./row-popup.svelte";
    import { ROW_GRID } from "./row-grid";
    import RootListHeading from "./RootListHeading.svelte";
    import RowButtons from "./RowButtons.svelte";
    import RowPopups from "./RowPopups.svelte";
    import { ShownRows } from "./shown-rows.svelte";
    import type { RowRange } from "./shown-rows.svelte";
    import { buildAddItems, buildItemTypeItems } from "./type-items";
    import type { NeighborItem } from "./type-items";
    import type { SystemAccess } from "./system-access";
    import ValueRow from "./ValueRow.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Object or list whose fields or items are shown. */
        container: ObjectValue | ListValue;
        /** Settings of the object or list. */
        shape: Shape;
        /** Whether other values share the settings of the object or list, as in a list of one type. */
        isShared: boolean;
        /**
         * Object of a template that stands for the shown object. Undefined for one that follows none and for a list.
         */
        templateObject?: ObjectValue;
        /** Name of the template that holds that object. */
        templateName?: string;
        /** Whether the fields of the object can be unique, as in an item of a list of one type and in a template. */
        takesUnique: boolean;
        /** Whether the object or list is the root, which has no row of its own. */
        isRoot?: boolean;
        /** Whether the rows are the default values of a template. */
        isDefault: boolean;
        /** Whether the structure is locked. Fields then stay as they are, items come and go. */
        isLocked: boolean;
        /** Templates of the file. */
        templates: readonly Template[];
        /** Settings of the items of mixed lists, by the id of the item. */
        itemShapes: ReadonlyMap<number, Shape>;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Rows that are selected together. Null for fewer than two. */
        selectedRows: ShownSelection | null;
        /** Problems that the rows show. */
        problemMarks: ProblemMarks;
        /** Text to mark in the keys and values. Null marks nothing. */
        searchQuery: SearchQuery | null;
        /** Cut, copy, and paste for the rows. */
        clipboard: RowClipboard;
        /** Gives the items of a list, with those of every list that shares its item type. */
        findListItems: (listId: number) => readonly JsonValue[];
        onSelect: (id: number) => void;
        /** Add a value beside the row of a value. */
        onInsert: (id: number, side: RowSide) => void;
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
        /** Remove all selected rows. */
        onRemoveSelected: () => void;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
    }

    /** A field without its own name yet, or an item the user has not left yet. */
    interface NewEntry {
        readonly value: JsonValue; // as added
        readonly startId: number; // value that the user fills in first
        readonly isFilled: boolean; // a copy or pasted
        readonly visit: number;
        readonly documentBefore: JastriDocument;
        readonly returnId: string; // element that gets the focus when the entry is taken back
    }

    let {
        container,
        shape,
        isShared,
        templateObject,
        templateName,
        takesUnique,
        isRoot = false,
        isDefault,
        isLocked,
        templates,
        itemShapes,
        openIds,
        selectedId,
        selectedRows,
        problemMarks,
        searchQuery,
        clipboard,
        findListItems,
        onSelect,
        onInsert,
        onConvert,
        onEdit,
        onExtendTemplate,
        onEditCopies,
        onOpenSettings,
        onOpenTemplate,
        onFieldsSettled,
        onRemoveSelected,
        systemAccess,
    }: Props = $props();

    let namingId = $state<number | null>(null); // object or list whose name is a box
    let newEntry = $state.raw<NewEntry | null>(null);
    let itemTypes = $state.raw<MenuGroups>([]); // as the menu opened, a long list takes time to look through

    const popups = buildRowPopups();
    const shownRows = new ShownRows(() => entries.length);

    const isList = $derived(container.kind === "list");
    const itemTemplate = $derived(isList ? findItemTemplate(templates, shape) : undefined);
    // undefined for an object
    const listType = $derived(container.kind === "list" ? getItemType(container, shape, templates) : undefined);
    const isFixed = $derived(isLocked && !isList);
    const isEntryShared = $derived(isList ? listType !== "mixed" : isShared);
    const holder = $derived({
        container,
        shape,
        listType,
        itemTemplate,
        templateObject,
        templateName,
        takesUnique,
        templates,
        itemShapes,
    });
    const entries: readonly Entry[] = $derived(container.kind === "object" ? container.fields : container.items);
    const sharedType = $derived(findSharedType(holder));
    const takesEntries = $derived(!isLocked || sharedType !== undefined);
    // type of every new item. Undefined where the user has to pick one
    const startType = $derived.by(() => {
        if (container.kind !== "list" || (isLocked && !canStartItem(container, shape, templates))) {
            return undefined;
        }
        return sharedType;
    });

    const repeatedIds = $derived(findRepeatedIds(container));
    // right away, as the message of a formula says what to type
    const resultProblems = $derived(
        container.kind === "object" ? findResultProblems(container, shape, templateObject) : undefined,
    );

    const findOtherValue: FindFieldValue | undefined = $derived.by(() => {
        if (container.kind !== "object") {
            return undefined;
        }
        const object = container;
        return (key) => findFieldValue(object, templateObject, key);
    });

    const missingRows = new MissingRows();
    // a very long object shows the fields it lacks together with its last rows
    const objectRows = $derived.by(() => {
        if (container.kind !== "object" || templateObject === undefined || shownRows.hiddenCount > 0) {
            return undefined;
        }
        return missingRows.build(container, templateObject);
    });
    const rows = $derived(objectRows?.entries ?? shownRows.findShown(entries));

    onMount(() => {
        if (isDefault && isList) {
            return; // a list in a template starts empty
        }
        const { id } = container;
        clipboard.openRows.set(id, {
            takesNew: () => takesEntries,
            addBlank,
            buildNewItems,
            paste: (clip, index) => void paste(clip, index),
            remove: (valueId) => void remove(findIndex(valueId)),
            move: (valueId, index) => void move(findIndex(valueId), index),
            takesDrop: (value) => !isLocked || takesPasted(value) || (isList && findIndex(value.id) !== -1),
            receive: (value, index) => void receive(value, index),
            forget: (valueId) => missingRows.forget(valueId),
            keep: (clearedField) => missingRows.keep(clearedField),
            openMenu: (valueId, point) => popups.menu.open(valueId, point),
            isMenuOpen: (valueId) => popups.menu.isOpen(valueId),
            reveal: (valueId) => shownRows.reveal(findIndex(valueId)),
            findLabel: (valueId) => {
                const index = findIndex(valueId);
                return index === -1 ? undefined : getLabel(entries[index], index);
            },
            findMissingId: (key) => {
                const row = objectRows?.entries.find(
                    (entry) => "key" in entry && entry.key === key && isMissing(entry),
                );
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

    function findIndex(id: number): number {
        return entries.findIndex((entry) => entry.value.id === id);
    }

    function isSelected(id: number): boolean {
        return selectedId === id || selectedRows?.ids.has(id) === true;
    }

    function isMissing(entry: Entry): boolean {
        return objectRows?.missingIds.has(entry.value.id) ?? false;
    }

    function getLabel(entry: Entry, index: number): string {
        return buildLabel(entry, index, itemTemplate?.name, resolveEntryShape(holder, entry));
    }

    function getSummary(entry: Entry, value: ObjectValue | ListValue): string {
        return buildSummary(value, isList, resolveEntryShape(holder, entry));
    }

    // a blank in a template is for the user to fill in later, so it is no problem there
    function findBoxShape(entry: Entry): Shape {
        const entryShape = resolveEntryShape(holder, entry);
        return isDefault ? dropFieldSettings(entryShape) : entryShape;
    }

    function toggleTypeMenu(id: number): void {
        if (isLocked) {
            showLockMessage();
            return;
        }
        popups.typeMenu.toggle(id);
    }

    function toggleItemTypeMenu(list: ListValue, currentType: ItemType | undefined, isListShared: boolean): void {
        if (isLocked) {
            showLockMessage();
            return;
        }
        const choice = { currentType, items: findListItems(list.id), templates, isShared: isListShared };
        itemTypes = buildItemTypeItems(choice, (itemType) => {
            if (itemType !== currentType) {
                onConvert({ kind: "list", list, oldType: currentType, itemType });
            }
        });
        popups.itemTypeMenu.toggle(list.id);
    }

    // from the menu of its row, which closes first
    async function openItemTypeMenu(entry: Entry): Promise<void> {
        const { value } = entry;
        if (value.kind === "list") {
            await focusFirst(`row-${value.id}`);
            toggleItemTypeMenu(value, findInnerType(holder, entry), isEntryShared);
        }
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

    // on to the value, or to the heading of an object or list
    async function leaveName(id: number): Promise<void> {
        const newValue = newEntry?.value.id === id ? newEntry.value : null;
        namingId = null;
        newEntry = null;
        if (newValue === null) {
            await focusValue(id);
            return;
        }
        await focusNew(newValue);
        openMissingOptions(id);
    }

    function openMissingOptions(id: number): void {
        const entry = entries[findIndex(id)];
        if (isLocked) {
            return;
        }
        if (findEntryType(holder, entry) === "choice" && resolveEntryShape(holder, entry).options === undefined) {
            onOpenSettings(id); // nothing to choose from yet
        }
    }

    function addBlank(index: number): boolean {
        if (startType === undefined) {
            return false;
        }
        add(startType, index);
        return true;
    }

    // for a menu at a place
    function buildNewItems(index: number): MenuGroups {
        const onAdd = (type: FieldType | Template, itemType?: ItemType): void => add(type, index, itemType);
        const addItems = isLocked ? [] : buildAddItems(container, shape, templates, findNeighbor(index), onAdd);
        const pasteItem: MenuItem = {
            label: "Paste JSON...",
            icon: ClipboardPasteIcon,
            onSelect: () =>
                clipboard.onAskForJson({
                    text: "",
                    onPaste: (clip) => void paste(clip, index),
                    onCancel: () => void focusFirst(`row-${selectedId}`, `add-${container.id}`),
                }),
        };
        return [...addItems, [pasteItem]];
    }

    // the item above, or the one below for the first place
    function findNeighbor(index: number): NeighborItem | undefined {
        const entry = entries.at(Math.max(0, index - 1));
        if (!isList || entry === undefined) {
            return undefined;
        }
        const position = index === 0 ? "below" : "above";
        return {
            type: findEntryType(holder, entry),
            template: findEntryTemplate(holder, entry),
            position: index === entries.length ? "last" : position,
        };
    }

    function add(type: FieldType | Template, index: number, itemType?: ItemType): void {
        const addition = buildAddition(holder, type, index, itemType);
        const [{ value }] = addition.fields;
        if (value.kind === "object" || value.kind === "list") {
            openIds.add(value.id);
        }
        insert(index, addition, false);
    }

    function duplicate(index: number): void {
        const entry = entries[index];
        const addition = buildDuplicate(container, entry);
        if (openIds.has(entry.value.id)) {
            openIds.add(addition.fields[0].value.id);
        }
        insert(index + 1, addition, true);
    }

    // selects the last new row, closed and with no name box, so Ctrl+V again pastes below it
    async function paste(clip: Clip, index = entries.length): Promise<void> {
        const clips = splitClip(clip, container.kind);
        const fitted = sharedType === undefined ? { clips, isConverted: false } : fitClips(clips, sharedType);
        if (fitted === null) {
            const values = clips.map(({ value }) => value);
            refuse(values, () => void addClips(clips, index, (document) => makeMixedList(document, container.id)));
            await focusFirst(`row-${selectedId}`, `add-${container.id}`);
            return;
        }
        if (isLocked && !fitted.clips.every(({ value }) => takesPasted(value))) {
            showLockMessage();
            await focusFirst(`row-${selectedId}`, `add-${container.id}`);
            return;
        }
        if (fitted.isConverted) {
            showConversion();
        }
        await addClips(fitted.clips, index);
    }

    async function addClips(clips: readonly Clip[], index: number, prepare?: Edit): Promise<void> {
        const { fields, setSettings } = buildPasted(container, clips);
        const addition: Addition = { fields, setSettings: isLocked ? (document) => document : setSettings };
        shownRows.makeRoom(index, fields.length);
        onEdit((document) => {
            return applyAddition(prepare?.(document) ?? document, container, index, addition);
        }, buildVisit());
        const ids = fields.map(({ value }) => value.id);
        await focusFirst(`row-${ids.at(-1)}`, `row-${ids[0]}`); // not all of very many show
        if (!isList) {
            onFieldsSettled(ids);
        }
    }

    // the list may be gone by the time the user picks the button
    function refuse(values: readonly JsonValue[], onMix: () => void): void {
        if (sharedType === undefined) {
            return;
        }
        const mix = {
            label: "Make the list mixed",
            onClick: () => {
                if (clipboard.openRows.has(container.id)) {
                    onMix();
                }
            },
        };
        toast(buildRefusal(values, sharedType), { id: "item-fit", action: isLocked ? undefined : mix });
    }

    function showConversion(): void {
        if (sharedType !== undefined) {
            toast(`Changed to ${getItemTypeName(sharedType)} to fit the list.`, { id: "item-fit" });
        }
    }

    function takesPasted(value: JsonValue): boolean {
        return container.kind === "list" && takesPastedItem(value, container, shape, templates);
    }

    function insert(index: number, addition: Addition, isFilled: boolean): void {
        const visit = buildVisit();
        const { value } = addition.fields[0];
        const isEnd = index === entries.length;
        const returnId = isEnd ? `add-${container.id}` : `row-${entries[Math.max(0, index - 1)].value.id}`;
        shownRows.makeRoom(index);
        onEdit((document) => {
            const added = fillNew(applyAddition(document, container, index, addition), value.id);
            const newValue = findValue(added.root, value.id) ?? value;
            const startId = isFilled ? value.id : findStartId(added, newValue);
            newEntry = { value: newValue, startId, isFilled, visit, documentBefore: document, returnId };
            return added;
        }, visit);
        if (isList) {
            void startItem(value);
            return;
        }
        void openName(value.id);
    }

    // an ID in a template would be the same in every copy
    function fillNew(document: JastriDocument, id: number): JastriDocument {
        return isDefault ? document : fillIdentifiers(document, id);
    }

    // an edit of a value that is not in the document yet adds it
    function fillMissing(entry: Entry, edit: Edit, visit?: number): void {
        const object = templateObject;
        if (object === undefined || !("key" in entry)) {
            return;
        }
        const clearedField = missingRows.findCleared(entry.key);
        onEdit((document) => edit(addMissingField(document, container.id, object, entry, clearedField)), visit);
    }

    // without a row for a missing field, as in a very long object, the box would be gone
    function canLeaveObject({ value }: Entry): boolean {
        if (container.kind !== "object" || templateObject === undefined || objectRows === undefined) {
            return false;
        }
        return isRemembered(container, templateObject, value.id);
    }

    function changeValue(entry: Entry, newValue: JsonValue, visit?: number): void {
        const { id } = entry.value;
        const replace: Edit = (document) => replaceValue(document, id, newValue);
        if (isMissing(entry)) {
            fillMissing(entry, replace, visit);
            return;
        }
        if (!canLeaveObject(entry) || !isCleared(newValue, findEntryType(holder, entry))) {
            onEdit(replace, visit);
            return;
        }
        onEdit((document) => {
            const clearing = clearField(document, id);
            if (clearing === null) {
                return document;
            }
            missingRows.keep(clearing.clearedField);
            return clearing.document;
        }, visit);
    }

    async function addMissing(entry: Entry): Promise<void> {
        const { value } = entry;
        openIds.add(value.id);
        fillMissing(entry, (document) => fillNew(document, value.id));
        await focusNewValue(value, container.id);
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
        await focusNew(value, newEntry?.startId);
        openMissingOptions(value.id);
    }

    // the Add button, where a null goes on, can be far below a null in the middle
    async function focusNew(value: JsonValue, startId?: number): Promise<void> {
        if (value.kind === "null" && entries.at(-1)?.value.id !== value.id) {
            await focusFirst(`row-${value.id}`);
            return;
        }
        await focusNewValue(value, container.id, startId);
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
        const { visit, documentBefore, returnId } = newEntry;
        namingId = null;
        newEntry = null;
        onEdit(() => documentBefore, visit);
        await focusFirst(returnId);
    }

    async function move(index: number, target: number): Promise<void> {
        if (isFixed) {
            showLockMessage();
            return;
        }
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

    // from another object or list
    async function receive(value: JsonValue, index: number): Promise<void> {
        const fitted = sharedType === undefined ? value : convertItem(value, sharedType);
        if (fitted === null) {
            refuse([value], () => void moveHere(value.id, index, { isMixing: true }));
            return;
        }
        if (fitted === value) {
            await moveHere(value.id, index);
            return;
        }
        showConversion();
        await moveHere(value.id, index, { newValue: fitted });
    }

    async function moveHere(
        valueId: number,
        index: number,
        { newValue, isMixing = false }: { newValue?: JsonValue; isMixing?: boolean } = {},
    ): Promise<void> {
        const newKey = container.kind === "object" ? buildNewName(container) : "";
        let hasLostSettings = false;
        shownRows.makeRoom(index);
        onEdit((document) => {
            const target = isMixing ? makeMixedList(document, container.id) : document;
            const moved = moveEntryInto(target, valueId, container.id, index, newKey, newValue);
            hasLostSettings = moved.hasLostSettings;
            return moved.document;
        }, buildVisit());
        await focusFirst(`row-${valueId}`);
        if (hasLostSettings) {
            toast("Some settings did not fit the new place and are gone.", { id: "drop" });
        }
        onFieldsSettled([valueId]);
    }

    async function remove(index: number): Promise<void> {
        if (isFixed) {
            showLockMessage();
            return;
        }
        const { id } = entries[index].value;
        const neighbor = entries.at(index + 1) ?? entries[index - 1];
        onEdit((document) => removeEntry(document, id), buildVisit());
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
        if (value.kind !== "object" || template === undefined) {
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

    function runKey(event: KeyboardEvent, entry: Entry): void {
        const { value } = entry;
        const { id } = value;
        const isLastRow = rows.at(-1)?.value.id === id;
        const onFocusValue = (): void => void focusValue(id);
        const onContinue = (): void => continueAfter(entry);
        if (isMissing(entry)) {
            runMissingRowKey(event, { isLast: isLastRow, onFocusValue, onContinue });
            return;
        }
        runRowKey(event, {
            value,
            isNull: findEntryType(holder, entry) === "null",
            isBlankItem: isBlankItem(value),
            isLast: isLastRow && entries.at(-1)?.value.id === id,
            onFocusValue,
            onContinue,
            onRename: () => void openName(id),
            onCopyValue: () => clipboard.onCopyValue(id),
            onOpenMenu: () => popups.menu.toggle(id),
            onOpenTypeMenu: () => toggleTypeMenu(id),
            onInsert: (side) => onInsert(id, side),
            onMove: (step) => void move(findIndex(id), findIndex(id) + step),
            onRemove: () => void remove(findIndex(id)),
            onOpen: () => openIds.add(id),
            onToggle: () => toggle(id),
            onCancelItem: () => void cancelNewEntry(),
        });
    }

    // a list gets the next item, an object goes on to its Add button
    function continueAfter(entry: Entry): void {
        if (!isList) {
            document.getElementById(`add-${container.id}`)?.focus();
            return;
        }
        if (isBlankItem(entry.value) && entry.value.kind !== "boolean") {
            void cancelNewEntry(); // ends the run, an unchecked box is an answer though
            return;
        }
        if (sharedType !== undefined || isLocked) {
            addBlank(entries.length);
            return;
        }
        const type = findEntryType(holder, entry);
        add(type === "null" ? "number" : type, entries.length); // only a cleared number is a null with a box
    }

    // untouched, or typed in and cleared again
    function isBlankItem(value: JsonValue): boolean {
        if (!isList || newEntry?.value.id !== value.id || newEntry.isFilled) {
            return false;
        }
        if (value.kind === "text") {
            return value.text === ""; // a new ID is filled in
        }
        return value === newEntry.value || value.kind === "null";
    }
</script>

{#snippet showMore(gap: RowRange | null)}
    {#if gap !== null}
        <button
            type="button"
            class="text-link hover:bg-accent -mx-3.5 h-8 cursor-pointer justify-self-start rounded-sm px-3.5"
            data-stop
            onclick={() => shownRows.showMore(gap)}
        >
            Show more ({gap.end - gap.start} left)
        </button>
    {/if}
{/snippet}

{#snippet itemTypeButton(list: ListValue, itemType: ItemType | undefined, isListShared: boolean)}
    <ItemTypeButton
        listId={list.id}
        {itemType}
        {isLocked}
        isOpen={popups.itemTypeMenu.isOpen(list.id)}
        isTabStop={list.id === container.id}
        onclick={() => toggleItemTypeMenu(list, itemType, isListShared)}
    />
{/snippet}

{#if isRoot && container.kind === "list"}
    {#snippet rootTypeButton()}
        {#if container.kind === "list"}
            {@render itemTypeButton(container, listType, isShared)}
        {/if}
    {/snippet}
    <RootListHeading
        list={container}
        itemTypeButton={rootTypeButton}
        onPasteJson={isDefault || !takesEntries ? undefined : () => clipboard.onPasteInto(container.id)}
    />
{/if}

{#each rows as entry, place (entry.value.id)}
    {#snippet nameBox()}
        {#if container.kind === "object" && "key" in entry}
            <NameBox
                field={entry}
                object={container}
                isRepeated={repeatedIds.has(entry.value.id)}
                isRequired={findFieldSettings(holder, entry).isRequired === true}
                {searchQuery}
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
            type={findEntryType(holder, entry)}
            hasTypeButton={hasTypeButton(holder, entry)}
            typeName={entry.value.kind === "list" ? buildListName(findInnerType(holder, entry)) : undefined}
            problem={findTypeProblem(holder, entry, shownRows.toIndex(place))}
            updateLabel={isLocked ? undefined : findUpdateLabel(holder, entry)}
            {isLocked}
            isTypeMenuOpen={popups.typeMenu.isOpen(entry.value.id)}
            isMenuOpen={popups.menu.isOpen(entry.value.id)}
            isSelected={isSelected(entry.value.id)}
            onUpdateTemplate={() => extendTemplate(entry)}
            onToggleTypeMenu={() => toggleTypeMenu(entry.value.id)}
            onToggleMenu={() => popups.menu.toggle(entry.value.id)}
        />
    {/snippet}

    {#snippet innerTypeButton()}
        {#if entry.value.kind === "list"}
            {@render itemTypeButton(entry.value, findInnerType(holder, entry), isEntryShared)}
        {/if}
    {/snippet}

    {@render showMore(shownRows.findGap(place))}

    {#if isMissing(entry) && isOffered(entry.value)}
        <MissingRow
            valueId={entry.value.id}
            name={getLabel(entry, shownRows.toIndex(place))}
            field={findFieldSettings(holder, entry)}
            isRequired={!isDefault && findFieldSettings(holder, entry).isRequired}
            objectId={container.id}
            onAdd={() => void addMissing(entry)}
        />
    {:else if entry.value.kind === "object" || entry.value.kind === "list"}
        <section>
            <HeadingRow
                value={entry.value}
                label={getLabel(entry, shownRows.toIndex(place))}
                field={findFieldSettings(holder, entry)}
                summary={getSummary(entry, entry.value)}
                itemTypeButton={entry.value.kind === "list" ? innerTypeButton : undefined}
                templateName={findEntryTemplate(holder, entry)?.name}
                onOpenTemplate={() => openLinkedTemplate(entry)}
                isItem={isList}
                isExtra={isExtraField(holder, entry)}
                isRepeated={repeatedIds.has(entry.value.id)}
                {isLocked}
                hasInnerProblem={problemMarks.holderIds.has(entry.value.id)}
                isOpen={openIds.has(entry.value.id)}
                isSelected={isSelected(entry.value.id)}
                isOneOfSeveral={selectedRows?.ids.has(entry.value.id)}
                {searchQuery}
                nameBox={namingId === entry.value.id && !isLocked ? nameBox : undefined}
                actions={rowButtons}
                onSelect={() => onSelect(entry.value.id)}
                onToggle={() => toggle(entry.value.id)}
                onRename={() => void openName(entry.value.id)}
                onkeydown={(event) => runKey(event, entry)}
            />
            {#if openIds.has(entry.value.id)}
                <!-- guide line under the chevron, 17px per level. While rows make room for a dragged one, it changes its length -->
                <div
                    class={[
                        "before:bg-border @container relative mb-3 ml-0.5 pl-3.75 before:absolute before:top-(--guide-top,0px) before:bottom-(--guide-bottom,0px) before:left-0 before:w-px before:transition-[top,bottom] before:duration-150 before:ease-out motion-reduce:before:transition-none",
                        ROW_GRID,
                    ]}
                    data-guide
                    data-rows
                >
                    <EntryRows
                        container={entry.value}
                        shape={resolveEntryShape(holder, entry)}
                        isShared={isEntryShared || findEntryTemplate(holder, entry) !== undefined}
                        templateObject={findEntryTemplateObject(holder, entry)}
                        templateName={findEntryTemplate(holder, entry)?.name ?? templateName}
                        takesUnique={sharedType !== undefined || findEntryTemplate(holder, entry) !== undefined}
                        {templates}
                        {itemShapes}
                        {openIds}
                        {selectedId}
                        {selectedRows}
                        {problemMarks}
                        {searchQuery}
                        {clipboard}
                        {findListItems}
                        {onSelect}
                        {onInsert}
                        {onConvert}
                        {onEdit}
                        {onExtendTemplate}
                        {onEditCopies}
                        {onOpenSettings}
                        {onOpenTemplate}
                        {onFieldsSettled}
                        {onRemoveSelected}
                        {systemAccess}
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
            class="grid grid-cols-subgrid outline-none"
            tabindex="-1"
            data-stop
            data-container={isMissing(entry) ? container.id : undefined}
            onfocusin={() => onSelect(entry.value.id)}
            onkeydown={(event) => runKey(event, entry)}
            onfocusout={(event) => endNewItem(event, entry.value.id)}
        >
            <ValueRow
                label={getLabel(entry, shownRows.toIndex(place))}
                field={findFieldSettings(holder, entry)}
                isItem={isList}
                value={entry.value}
                isMissing={isMissing(entry)}
                {isDefault}
                isExtra={isExtraField(holder, entry)}
                isRepeated={repeatedIds.has(entry.value.id)}
                {isLocked}
                isRemembered={isMissing(entry) || canLeaveObject(entry)}
                type={findEntryType(holder, entry)}
                shape={findBoxShape(entry)}
                formula={isList ? undefined : resolveEntryShape(holder, entry).formula}
                {findOtherValue}
                resultProblem={"key" in entry ? resultProblems?.get(entry.key) : undefined}
                repeatMessage={problemMarks.repeatMessages.get(entry.value.id)}
                isSelected={isSelected(entry.value.id)}
                isOneOfSeveral={selectedRows?.ids.has(entry.value.id)}
                searchQuery={isMissing(entry) ? null : searchQuery}
                onChange={(newValue, visit) => changeValue(entry, newValue, visit)}
                onOpenSettings={() => void openEntrySettings(entry)}
                {systemAccess}
                addVisit={isList && newEntry?.value.id === entry.value.id ? newEntry.visit : undefined}
                nameBox={isList || isMissing(entry) || isLocked ? undefined : nameBox}
                actions={isMissing(entry) ? undefined : rowButtons}
            />
        </div>
    {/if}
{/each}

{@render showMore(shownRows.findGap(rows.length))}

{#if isDefault && isList}
    {#if entries.length === 0}
        <EmptyNote containerId={container.id} text="Empty by default" />
    {/if}
{:else if takesEntries}
    <AddButton
        {container}
        newItems={startType === undefined ? buildNewItems(entries.length) : []}
        onAdd={() => addBlank(entries.length)}
    />
{:else if rows.length === 0}
    <EmptyNote containerId={container.id} text={isList ? "No items" : "No fields"} />
{/if}

<RowPopups
    {popups}
    {selectedRows}
    {holder}
    {openIds}
    {isLocked}
    isShared={isEntryShared}
    {isDefault}
    {onEdit}
    onUpdateTemplate={extendTemplate}
    onAddToTemplate={addToTemplate}
    {onEditCopies}
    {onOpenSettings}
    onOpenTemplate={openLinkedTemplate}
    onRename={(id) => void openName(id)}
    {onInsert}
    {onConvert}
    onChangeItemType={(entry) => void openItemTypeMenu(entry)}
    {clipboard}
    onDuplicate={duplicate}
    onMove={(index, target) => void move(index, target)}
    onRemove={(index) => void remove(index)}
    {onRemoveSelected}
/>
<Menu anchor={popups.itemTypeMenu.anchor} groups={itemTypes} onClose={() => popups.itemTypeMenu.close()} />
