<script lang="ts">
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import Menu from "../controls/Menu.svelte";
    import { checkItemKind } from "../document/checks";
    import type { JastriDocument } from "../document/document";
    import { addField, addItem, copyShape, moveEntry, removeEntry } from "../document/edits";
    import type { Edit } from "../document/edits";
    import { addFieldToTemplate, findExtraFields, updateTemplate } from "../document/extra-fields";
    import { addMissingField } from "../document/missing-fields";
    import { EMPTY_SHAPE } from "../document/shape";
    import type { Shape } from "../document/shape";
    import { makeMixedList } from "../document/shape-home";
    import { findItemTemplate, findOwnTemplate, resolveItemShape } from "../document/template";
    import type { Template } from "../document/template";
    import { detachFromTemplate, linkCopy, makeTemplate } from "../document/template-edits";
    import { copyValue } from "../document/value";
    import type { Entry, Field, GroupValue, JsonValue, ListValue } from "../document/value";
    import AddButton from "./AddButton.svelte";
    import type { Conversion } from "./conversion";
    import { buildLabel, buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte"; // groups and lists nest
    import { buildNewName } from "./field-name";
    import { buildFirstValue, getFieldType, setFieldType } from "./field-types";
    import type { FieldType } from "./field-types";
    import { buildListName, getItemType, setItemType } from "./item-type";
    import type { ItemType } from "./item-type";
    import { focusFirst } from "./focus";
    import HeadingRow from "./HeadingRow.svelte";
    import { buildGroupRows, isOffered } from "./missing-rows";
    import MissingRow from "./MissingRow.svelte";
    import NameBox from "./NameBox.svelte";
    import { findRowCommand } from "./row-shortcuts";
    import RowButtons from "./RowButtons.svelte";
    import RowMenu from "./RowMenu.svelte";
    import SettingsForm from "./SettingsForm.svelte";
    import TemplateForm from "./TemplateForm.svelte";
    import { buildItemTypeItems, buildTypeItems } from "./type-items";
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
        /** Whether the group or list is the root, which has no row of its own. */
        isRoot?: boolean;
        /** Templates of the file. */
        templates: readonly Template[];
        /** Settings of the items of mixed lists, by the id of the item. */
        itemShapes: ReadonlyMap<number, Shape>;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        onSelect: (id: number) => void;
        onConvert: (conversion: Conversion) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    /** A field without its own name yet, or an item the user has not left yet. */
    interface NewEntry {
        readonly value: JsonValue; // as added
        readonly isFilled: boolean; // a copy or pasted
        readonly visit: number;
        readonly documentBefore: JastriDocument;
    }

    const ROWS_STEP = 200; // more at once makes the page slow

    let {
        container,
        shape,
        isShared,
        templateGroup,
        isRoot = false,
        templates,
        itemShapes,
        openIds,
        selectedId,
        onSelect,
        onConvert,
        onEdit,
    }: Props = $props();

    let shownCount = $state(ROWS_STEP);
    let addedCount = $state(0); // rows at the end that show even when rows before them do not
    let namingId = $state<number | null>(null); // group or list whose name is a box
    let newEntry = $state.raw<NewEntry | null>(null);
    let menuId = $state<number | null>(null); // row the menu was last opened for
    let menuAnchor = $state.raw<HTMLElement | null>(null);
    let typeMenuId = $state<number | null>(null); // row the menu of types was last opened for
    let typeMenuAnchor = $state.raw<HTMLElement | null>(null);
    let settingsId = $state<number | null>(null); // row the settings form was last opened for
    let settingsAnchor = $state.raw<HTMLElement | null>(null);
    let templateSourceId = $state<number | null>(null); // row the template form was last opened for
    let templateAnchor = $state.raw<HTMLElement | null>(null);

    const isList = $derived(container.kind === "list");
    const itemShape = $derived(resolveItemShape(templates, shape));
    const itemTemplate = $derived(isList ? findItemTemplate(templates, shape) : undefined);
    // undefined for a group
    const listType = $derived(container.kind === "list" ? getItemType(container, shape, templates) : undefined);
    const isTypedList = $derived(listType !== undefined && listType !== "mixed");
    const isEntryShared = $derived(isList ? listType !== "mixed" : isShared);
    const entries: readonly Entry[] = $derived(container.kind === "group" ? container.fields : container.items);
    const hiddenCount = $derived(Math.max(0, entries.length - shownCount - addedCount));
    const shownEntries = $derived(
        hiddenCount === 0 ? entries : [...entries.slice(0, shownCount), ...entries.slice(shownCount + hiddenCount)],
    );

    const missingDrafts = new WeakMap<Field, Field>();
    // a very long group shows the fields it lacks together with its last rows
    const groupRows = $derived.by(() => {
        if (container.kind !== "group" || templateGroup === undefined || hiddenCount > 0) {
            return undefined;
        }
        return buildGroupRows(container, templateGroup, missingDrafts);
    });
    const rows = $derived(groupRows?.entries ?? shownEntries);

    // the new entry was undone
    $effect.pre(() => {
        if (newEntry !== null && findIndex(newEntry.value.id) === -1) {
            newEntry = null;
        }
    });

    const menuIndex = $derived(menuId === null ? -1 : findIndex(menuId));
    const typeMenuIndex = $derived(typeMenuId === null ? -1 : findIndex(typeMenuId));
    const settingsIndex = $derived(settingsId === null ? -1 : findIndex(settingsId));

    const typeItems = $derived.by(() => {
        if (typeMenuIndex === -1) {
            return [];
        }
        const entry = entries[typeMenuIndex];
        const entryShape = resolveEntryShape(entry);
        return buildTypeItems(entry.value, entryShape, templates, isEntryShared, isTypedList, (type, itemType) => {
            convert(entry, type, itemType);
        });
    });

    const rootItemTypes = $derived.by(() => {
        if (!isRoot || listType === undefined) {
            return undefined;
        }
        return buildItemTypeItems(container, shape, templates, false, (itemType) => {
            onConvert({ value: container, shape, type: "list", itemType, onOpenSettings: () => {} });
        });
    });

    function findIndex(id: number): number {
        return entries.findIndex((entry) => entry.value.id === id);
    }

    // the settings of a value that follows a template are in the template
    function resolveEntryShape(entry: Entry): Shape {
        const ownShape = getOwnShape(entry);
        return findOwnTemplate(templates, ownShape, entry.value)?.shape ?? ownShape;
    }

    function findTemplate(entry: Entry): Template | undefined {
        if (itemTemplate !== undefined) {
            return itemTemplate.value.kind === entry.value.kind ? itemTemplate : undefined;
        }
        return findOwnTemplate(templates, getOwnShape(entry), entry.value);
    }

    function getOwnShape(entry: Entry): Shape {
        if (!("key" in entry)) {
            const ownShape = listType === "mixed" ? itemShapes.get(entry.value.id) : undefined;
            return ownShape ?? itemShape;
        }
        return shape.fields?.get(entry.key) ?? EMPTY_SHAPE;
    }

    function isMissing(entry: Entry): boolean {
        return groupRows?.missingIds.has(entry.value.id) ?? false;
    }

    function isExtra(entry: Entry): boolean {
        return "key" in entry && templateGroup?.fields.every((field) => field.key !== entry.key) === true;
    }

    // for the rows inside a group
    function findTemplateGroup(entry: Entry): GroupValue | undefined {
        const templateField =
            "key" in entry ? templateGroup?.fields.find((field) => field.key === entry.key) : undefined;
        const value = findTemplate(entry)?.value ?? templateField?.value;
        return value?.kind === "group" ? value : undefined;
    }

    function getLabel(entry: Entry, index: number): string {
        return buildLabel(entry, index, itemTemplate?.name);
    }

    function getSummary(entry: Entry, value: GroupValue | ListValue): string {
        return buildSummary(value, isList, findItemTemplate(templates, resolveEntryShape(entry))?.name);
    }

    // for a group that holds extra fields
    function findUpdateLabel(entry: Entry): string | undefined {
        const { value } = entry;
        const template = findTemplate(entry);
        if (value.kind !== "group" || template === undefined) {
            return undefined;
        }
        return findExtraFields(value, template, templates).length === 0 ? undefined : `Update ${template.name}`;
    }

    function findTypeName(entry: Entry): string | undefined {
        const { value } = entry;
        if (value.kind !== "list") {
            return undefined;
        }
        return buildListName(getItemType(value, resolveEntryShape(entry), templates));
    }

    function findTypeProblem(entry: Entry, index: number): string | null {
        if (!isList) {
            return null;
        }
        return checkItemKind(entry.value, shape, templates, `Item ${index + 1}`)?.message ?? null;
    }

    // a cleared number stays a number while its limits are typed
    function findEntryType(entry: Entry): FieldType {
        if (entry.value.kind === "null" && settingsAnchor !== null && settingsId === entry.value.id) {
            return "number";
        }
        return getFieldType(entry.value, resolveEntryShape(entry));
    }

    function isNullRow(value: JsonValue): boolean {
        return findEntryType(entries[findIndex(value.id)]) === "null";
    }

    function convert(entry: Entry, type: FieldType, itemType?: ItemType): void {
        const { value } = entry;
        onConvert({
            value,
            shape: resolveEntryShape(entry),
            type,
            itemType,
            list: listType !== undefined && isLeavingType(type) ? { id: container.id, itemType: listType } : undefined,
            onOpenSettings: () => openSettings(value.id),
        });
    }

    // whether an item of the type makes a list of one type mixed
    function isLeavingType(type: FieldType): boolean {
        const itemType = itemTemplate?.value.kind ?? listType;
        return isTypedList && type !== "null" && type !== itemType;
    }

    // place in the group or list, from the place on screen
    function toIndex(place: number): number {
        return place < shownCount ? place : place + hiddenCount;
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
        if (findEntryType(entry) === "choice" && resolveEntryShape(entry).options === undefined) {
            openSettings(id); // nothing to choose from yet
        }
    }

    function add(type: FieldType | Template, itemType?: ItemType): void {
        if (typeof type !== "string") {
            const copy = copyValue(type.value);
            append(copy, false, (document) => linkCopy(document, copy.id, type));
            return;
        }
        const value = buildFirstValue(type);
        const lastEntry = listType === "mixed" ? entries.at(-1) : undefined;
        const isSameAsLast =
            lastEntry !== undefined && findEntryType(lastEntry) === type && findTemplate(lastEntry) === undefined;
        append(value, false, (document) => {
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

    function append(value: JsonValue, isFilled: boolean, setSettings?: Edit): void {
        addedCount += 1;
        if (value.kind === "group" || value.kind === "list") {
            openIds.add(value.id);
        }
        const newName = container.kind === "group" ? buildNewName(container) : "";
        insert(entries.length, value, newName, isFilled, setSettings);
    }

    function duplicate(index: number): void {
        const entry = entries[index];
        if (index < shownCount) {
            shownCount += 1;
        } else {
            addedCount += 1;
        }
        const value = copyValue(entry.value);
        if (openIds.has(entry.value.id)) {
            openIds.add(value.id);
        }
        const newName = container.kind === "group" && "key" in entry ? buildNewName(container, entry.key) : "";
        insert(index + 1, value, newName, true, (document) => copyShape(document, entry.value.id, value.id));
    }

    // an item has no name
    function insert(index: number, value: JsonValue, name: string, isFilled: boolean, setSettings?: Edit): void {
        const { id: containerId } = container;
        const visit = buildVisit();
        onEdit((document) => {
            newEntry = { value, isFilled, visit, documentBefore: document };
            const added = isList
                ? addItem(document, containerId, index, value)
                : addField(document, containerId, index, name, value);
            return setSettings?.(added) ?? added;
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
        openSettings(entry.value.id);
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
        const target = index + step;
        if (target < 0 || target >= entries.length) {
            return;
        }
        // the row stays on screen when its new place was hidden
        if (index < shownCount && target >= shownCount) {
            shownCount += 1;
        }
        if (index >= shownCount + hiddenCount && target < shownCount + hiddenCount) {
            addedCount += 1;
        }
        const { id } = entries[index].value;
        const focused = document.activeElement;
        onEdit((document) => moveEntry(document, id, target));
        await tick();
        if (focused instanceof HTMLElement) {
            focused.focus(); // a moved box loses the focus
        }
    }

    function moveFromMenu(index: number, step: -1 | 1): void {
        document.getElementById(`menu-${entries[index].value.id}`)?.focus(); // the closing menu still has it
        void move(index, step);
    }

    async function remove(index: number): Promise<void> {
        const { id } = entries[index].value;
        const neighbor = entries.at(index + 1) ?? entries[index - 1];
        onEdit((document) => removeEntry(document, id));
        if (neighbor === undefined) {
            await focusFirst(`add-${container.id}`);
            return;
        }
        await focusFirst(`row-${neighbor.value.id}`);
    }

    function toggleMenu(id: number): void {
        menuAnchor = menuAnchor !== null && menuId === id ? null : document.getElementById(`menu-${id}`);
        menuId = id;
    }

    function openSettings(id: number): void {
        settingsAnchor = document.getElementById(`menu-${id}`);
        settingsId = id;
    }

    function openTemplateForm(id: number): void {
        templateAnchor = document.getElementById(`menu-${id}`);
        templateSourceId = id;
    }

    function addTemplate(name: string): void {
        const sourceId = templateSourceId;
        if (sourceId === null) {
            return;
        }
        onEdit((document) => makeTemplate(document, sourceId, name));
        void focusFirst(`row-${sourceId}`);
    }

    function editLink(id: number, edit: Edit): void {
        onEdit(edit);
        void focusFirst(`row-${id}`); // the button may be gone
    }

    function toggleTypeMenu(id: number): void {
        const isOpen = typeMenuAnchor !== null && typeMenuId === id;
        typeMenuAnchor = isOpen ? null : document.getElementById(`type-${id}`);
        typeMenuId = id;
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
            await focusFirst(`add-${container.id}`);
            return;
        }
        const isFromTemplate = value.kind === "group" && newEntry?.value === value && !newEntry.isFilled;
        await focusValue(isFromTemplate ? value.fields[0].value.id : value.id);
    }

    async function focusValue(id: number): Promise<void> {
        await focusFirst(`value-${id}`, `heading-${id}`, `row-${id}`); // a null has no box
    }

    function endNaming(): void {
        namingId = null;
        newEntry = null;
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
            case "openMenu":
                toggleMenu(value.id);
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

{#snippet showMore()}
    <button
        type="button"
        class="text-link hover:bg-accent -mx-3.5 h-8 cursor-pointer rounded-sm px-3.5"
        data-stop
        onclick={() => (shownCount += ROWS_STEP)}
    >
        Show more ({hiddenCount} left)
    </button>
{/snippet}

{#each rows as entry, place (entry.value.id)}
    {#snippet nameBox()}
        {#if container.kind === "group" && "key" in entry}
            <NameBox
                field={entry}
                group={container}
                {onEdit}
                addVisit={newEntry?.value.id === entry.value.id ? newEntry.visit : undefined}
                onDone={() => void leaveName(entry.value.id)}
                onCancel={() => void cancelName(entry.value.id)}
                onLeave={endNaming}
            />
        {/if}
    {/snippet}

    {#snippet rowButtons()}
        <RowButtons
            valueId={entry.value.id}
            rowLabel={getLabel(entry, toIndex(place))}
            type={findEntryType(entry)}
            typeName={findTypeName(entry)}
            problem={findTypeProblem(entry, toIndex(place))}
            updateLabel={findUpdateLabel(entry)}
            isTypeMenuOpen={typeMenuAnchor !== null && typeMenuId === entry.value.id}
            isMenuOpen={menuAnchor !== null && menuId === entry.value.id}
            onUpdateTemplate={() => editLink(entry.value.id, (document) => updateTemplate(document, entry.value.id))}
            onToggleTypeMenu={() => toggleTypeMenu(entry.value.id)}
            onToggleMenu={() => toggleMenu(entry.value.id)}
        />
    {/snippet}

    {#if hiddenCount > 0 && place === shownCount}
        {@render showMore()}
    {/if}

    {#if isMissing(entry) && isOffered(entry.value)}
        <MissingRow name={getLabel(entry, toIndex(place))} onAdd={() => void addMissing(entry)} />
    {:else if entry.value.kind === "group" || entry.value.kind === "list"}
        <section>
            <HeadingRow
                valueId={entry.value.id}
                label={getLabel(entry, toIndex(place))}
                summary={getSummary(entry, entry.value)}
                templateName={findTemplate(entry)?.name}
                isItem={isList}
                isExtra={isExtra(entry)}
                isOpen={openIds.has(entry.value.id)}
                isSelected={selectedId === entry.value.id}
                nameBox={namingId === entry.value.id ? nameBox : undefined}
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
                        shape={resolveEntryShape(entry)}
                        isShared={isEntryShared || findTemplate(entry) !== undefined}
                        templateGroup={findTemplateGroup(entry)}
                        {templates}
                        {itemShapes}
                        {openIds}
                        {selectedId}
                        {onSelect}
                        {onConvert}
                        {onEdit}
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
            onfocusin={() => onSelect(entry.value.id)}
            onkeydown={(event) => (isMissing(entry) ? runMissingKey : runRowKey)(event, entry.value)}
            onfocusout={(event) => endNewItem(event, entry.value.id)}
        >
            <ValueRow
                label={getLabel(entry, toIndex(place))}
                isItem={isList}
                value={entry.value}
                isMissing={isMissing(entry)}
                isExtra={isExtra(entry)}
                type={findEntryType(entry)}
                shape={resolveEntryShape(entry)}
                isSelected={selectedId === entry.value.id}
                onEdit={isMissing(entry) ? (edit, visit) => fillMissing(entry, edit, visit) : onEdit}
                onOpenSettings={() => void openEntrySettings(entry)}
                addVisit={isList && newEntry?.value.id === entry.value.id ? newEntry.visit : undefined}
                nameBox={isList || isMissing(entry) ? undefined : nameBox}
                actions={isMissing(entry) ? noButtons : rowButtons}
            />
        </div>
    {/if}
{/each}

{#if hiddenCount > 0 && addedCount === 0}
    {@render showMore()}
{/if}

<AddButton
    {container}
    {shape}
    {templates}
    lastTemplate={entries.length === 0 ? undefined : findTemplate(entries[entries.length - 1])}
    lastShape={entries.length === 0 ? EMPTY_SHAPE : resolveEntryShape(entries[entries.length - 1])}
    itemTypes={rootItemTypes}
    onAdd={add}
    onPaste={(value) => append(value, true)}
/>

{#if menuIndex !== -1}
    <RowMenu
        anchor={menuAnchor}
        value={entries[menuIndex].value}
        type={findEntryType(entries[menuIndex])}
        shape={resolveEntryShape(entries[menuIndex])}
        {templates}
        isItem={isList}
        isShared={isEntryShared}
        isAsking={isTypedList}
        isFollowing={findTemplate(entries[menuIndex]) !== undefined}
        isExtra={isExtra(entries[menuIndex])}
        updateLabel={findUpdateLabel(entries[menuIndex])}
        isFirst={menuIndex === 0}
        isLast={menuIndex === entries.length - 1}
        onClose={() => (menuAnchor = null)}
        onRename={() => void openName(entries[menuIndex].value.id)}
        onConvert={(type, itemType) => convert(entries[menuIndex], type, itemType)}
        onOpenSettings={() => openSettings(entries[menuIndex].value.id)}
        onUpdateTemplate={() => {
            const { id } = entries[menuIndex].value;
            editLink(id, (document) => updateTemplate(document, id));
        }}
        onAddToTemplate={() => {
            const { id } = entries[menuIndex].value;
            editLink(id, (document) => addFieldToTemplate(document, id));
        }}
        onDetach={() => {
            const { id } = entries[menuIndex].value;
            editLink(id, (document) => detachFromTemplate(document, id));
        }}
        onMakeTemplate={() => openTemplateForm(entries[menuIndex].value.id)}
        onDuplicate={() => duplicate(menuIndex)}
        onMove={(step) => moveFromMenu(menuIndex, step)}
        onRemove={() => void remove(menuIndex)}
    />
{/if}

{#if typeMenuIndex !== -1}
    <Menu anchor={typeMenuAnchor} groups={[typeItems]} onClose={() => (typeMenuAnchor = null)} />
{/if}

{#if settingsIndex !== -1 && settingsAnchor !== null}
    <SettingsForm
        anchor={settingsAnchor}
        valueId={entries[settingsIndex].value.id}
        label={getLabel(entries[settingsIndex], settingsIndex)}
        type={findEntryType(entries[settingsIndex])}
        shape={resolveEntryShape(entries[settingsIndex])}
        isShared={isEntryShared}
        {onEdit}
        onEscape={() => void focusFirst(`row-${settingsId}`)}
        onClose={() => (settingsAnchor = null)}
    />
{/if}

{#if templateAnchor !== null}
    <TemplateForm
        anchor={templateAnchor}
        {templates}
        onMake={addTemplate}
        onEscape={() => void focusFirst(`row-${templateSourceId}`)}
        onClose={() => (templateAnchor = null)}
    />
{/if}
