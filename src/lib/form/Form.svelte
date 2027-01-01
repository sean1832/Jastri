<script lang="ts">
    import { tick } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import { toast } from "svelte-sonner";
    import Menu from "../controls/Menu.svelte";
    import { buildMenuPoint } from "../controls/menu-point";
    import type { MenuPoint } from "../controls/menu-point";
    import QuestionDialog from "../controls/QuestionDialog.svelte";
    import type { Question } from "../controls/QuestionDialog.svelte";
    import { IS_MAC } from "../controls/shortcut-key";
    import { findCommand } from "../controls/shortcuts";
    import { findTextBox } from "../controls/text-box";
    import type { Clip } from "../document/clip";
    import {
        findItems,
        findOuterIds,
        findParent,
        findValue,
        removeEntries,
        replaceValue,
        retypeValue,
    } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { JastriDocument } from "../document/document";
    import { fillIdentifiers } from "../document/identifiers";
    import { JsonError } from "../document/json";
    import { keepItemKind } from "../document/lock";
    import type { FoundProblem } from "../document/problems";
    import type { Schema } from "../document/schema";
    import type { SearchQuery } from "../document/search";
    import { findPlacedEntries, makeMixedList } from "../document/shape-home";
    import type { Template } from "../document/template";
    import type { ClearedField } from "../document/missing-fields";
    import type { Entry, JsonValue } from "../document/value";
    import type { ValuePlace } from "../document/value-range";
    import type { Conversion, TypedList } from "./conversion";
    import { buildCount } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte";
    import { buildFirstValue, convertValue, getFieldType, getFieldTypeLook, setFieldType } from "./field-types";
    import { focusFirst } from "./focus";
    import { findPlaceBeside } from "./insert-place";
    import type { RowSide } from "./insert-place";
    import {
        buildListName,
        changeItemType,
        convertToList,
        countItemLosses,
        getItemType,
        setItemType,
    } from "./item-type";
    import type { ItemType } from "./item-type";
    import { showLockMessage } from "./lock-message";
    import { findPlaceAtEnd, findPlaceBelow } from "./paste-place";
    import type { PastePlace } from "./paste-place";
    import PasteDialog from "./PasteDialog.svelte";
    import type { ProblemMarks } from "./problem-marks";
    import { buildClipboardText, readClipboardText } from "./row-clipboard";
    import type { PasteRequest, RowClipboard } from "./row-clipboard";
    import { ROW_GRID } from "./row-grid";
    import { selectRange, toggleRow } from "./row-selection";
    import type { RowSelection, ShownSelection } from "./row-selection";
    import RowDrag from "./RowDrag.svelte";
    import RowInsert from "./RowInsert.svelte";
    import { buildTypeItems } from "./type-items";
    import TypeButton from "./TypeButton.svelte";
    import type { SystemAccess } from "./system-access";
    import ValueRow from "./ValueRow.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Root value of the file, or the default values of a template. */
        root: JsonValue;
        /** Templates and settings of the file. */
        schema: Schema;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Text of one level of the file. */
        indentation: string;
        /** Template that the values belong to. Undefined for the data. */
        template?: Template;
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
        /** Receives null when the focus goes to an Add button, which is not a row. */
        onSelect: (id: number | null) => void;
        /** Receives several rows to select together. Null goes back to the active one. */
        onSelectRows: (selection: RowSelection | null) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives an edit that adds fields to a template, and the ids of the values in those fields. */
        onExtendTemplate: (edit: Edit, valueIds: readonly number[]) => void;
        /** Receives the id of a value whose field is to be edited in every copy of its template. */
        onEditCopies: (id: number) => void;
        /** Receives the id of the value whose settings to show. */
        onOpenSettings: (id: number) => void;
        /** Receives the key of the template to show. */
        onOpenTemplate: (key: string) => void;
        /** Receives the id of a value once its field got its name, or was removed. Several for fields that were pasted at once. */
        onFieldsSettled: (ids: readonly number[]) => void;
        /** Gives the text on the clipboard, empty without any. */
        onReadClipboard: () => Promise<string>;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
    }

    /** A change that loses data, to confirm first. */
    interface LossQuestion {
        readonly title: string;
        readonly text: string;
        /** Value in the row that gets the focus back when the user cancels. */
        readonly value: JsonValue;
        readonly onChange: () => void;
    }

    const OWN_KEYS = "[role=menu], [role=dialog], [role=alertdialog], [role=search], aside, #problems, #json-view"; // these keep their keys and clipboard
    const ROW_KEYS = ["Enter", " ", "ArrowLeft", "ArrowRight", "Delete"];

    let {
        root,
        schema,
        page,
        indentation,
        template,
        openIds,
        selectedId,
        selectedRows,
        problemMarks,
        searchQuery,
        onSelect,
        onSelectRows,
        onEdit,
        onExtendTemplate,
        onEditCopies,
        onOpenSettings,
        onOpenTemplate,
        onFieldsSettled,
        onReadClipboard,
        systemAccess,
    }: Props = $props();

    const { rootShape, templates, itemShapes, isLocked } = $derived(schema);

    let form: HTMLElement;
    let isSelecting = false; // the button went down to select several rows
    let rowInsert = $state.raw<ReturnType<typeof RowInsert>>();
    let question = $state.raw<Question | null>(null);
    let typeMenuAnchor = $state.raw<HTMLElement | null>(null); // for a root that is a primitive value
    let pasteRequest = $state.raw<PasteRequest | null>(null);

    const clipboard: RowClipboard = {
        openRows: new Map(),
        onCut: (id) => void copyRow(id, "cut"),
        onCopy: (id) => void copyRow(id, "copy"),
        onCopyValue: (id) => void copyRow(id, "copyValue"),
        onPaste: (id) => void pasteFromMenu(id),
        onAskForJson: (request) => (pasteRequest = request),
    };

    /**
     * Label of a row on screen.
     *
     * @param containerId - Id of the object or list that holds the value.
     * @param valueId - Id of the value.
     * @returns Label. Undefined for a row that is gone.
     */
    export function findLabel(containerId: number, valueId: number): string | undefined {
        return clipboard.openRows.get(containerId)?.findLabel(valueId);
    }

    /**
     * Keep the row of a field that the user left blank outside the rows, such as in the side panel.
     *
     * @param objectId - Id of the object that had the field.
     * @param clearedField - Field that was cleared out of the object.
     */
    export function keepRow(objectId: number, clearedField: ClearedField): void {
        clipboard.openRows.get(objectId)?.keep(clearedField);
    }

    /**
     * Open the objects and lists around a problem, and focus the box or row that has it.
     *
     * @param problem - Problem to go to. Without a row for a missing field, its object gets the focus.
     */
    export async function goToProblem(problem: FoundProblem): Promise<void> {
        const { containerIds, valueId, isKeyProblem, missingKey } = problem;
        await openAround(containerIds, valueId);
        const objectId = containerIds.at(-1) ?? root.id;
        const missingId = missingKey && clipboard.openRows.get(objectId)?.findMissingId(missingKey);
        const id = valueId ?? missingId ?? objectId;
        const nameIds = isKeyProblem ? [`name-${id}`] : [];
        await focusFirst(...nameIds, `value-${id}`, `heading-${id}`, `row-${id}`, `add-${id}`);
    }

    /**
     * Open the objects and lists around a value. Neither the focus nor the selection changes.
     *
     * @param place - Value to show.
     */
    export async function showValue({ containerIds, valueId }: ValuePlace): Promise<void> {
        await openAround(containerIds, valueId);
        await tick(); // its row is on screen now
    }

    // from the root inwards, as each one draws the rows of the next
    async function openAround(containerIds: readonly number[], valueId?: number): Promise<void> {
        for (const [index, containerId] of containerIds.entries()) {
            if (containerId !== root.id) {
                openIds.add(containerId); // the root is always open
            }
            await tick(); // its rows are on screen now
            const innerId = containerIds.at(index + 1) ?? valueId;
            if (innerId !== undefined) {
                clipboard.openRows.get(containerId)?.reveal(innerId);
            }
        }
    }

    // asks first when the change loses data, or could be meant for the whole list
    function convert(conversion: Conversion): void {
        const { value, shape, type, itemType, list } = conversion;
        if (value.kind === "list" && type === "list" && itemType !== undefined) {
            convertItems({ id: value.id, itemType: getItemType(value, shape, templates) }, itemType, conversion);
            return;
        }
        if (list === undefined || type === "null") {
            convertValueAlone(conversion);
            return;
        }
        const convertAll = (): void => {
            convertItems(list, type, conversion);
        };
        if (findItems({ root, schema }, list.id).every((item) => item.id === value.id || item.kind === "null")) {
            convertAll(); // no other item to ask about
            return;
        }
        question = {
            title: `Change this item or every item to ${getFieldTypeLook(type).label}?`,
            choices: [
                { label: "This item", answer: "item", variant: "secondary" },
                { label: "Every item", answer: "all", variant: "primary" },
            ],
            onAnswer: (answer) => {
                question = null;
                switch (answer) {
                    case "item":
                        convertValueAlone(conversion);
                        break;
                    case "all":
                        convertAll();
                        break;
                    default:
                        focusValue(value.id);
                }
            },
        };
    }

    function convertItems(list: TypedList, itemType: ItemType, conversion: Conversion): void {
        const change = (): void => {
            onEdit((document) => fillNew(changeItemType(document, list.id, itemType), list.id));
            void finish(conversion);
        };
        const lossCount = countItemLosses({ root, schema }, list.id, itemType);
        if (lossCount === 0) {
            change();
            return;
        }
        const items = lossCount === 1 ? "1 item" : `${lossCount} items`;
        askToLoseData({
            title: `Change ${buildListName(list.itemType)} to ${buildListName(itemType)}?`,
            text: `This removes the current value of ${items}.`,
            value: conversion.value,
            onChange: change,
        });
    }

    function convertValueAlone(conversion: Conversion): void {
        const { value, shape, type, itemType } = conversion;
        const newValue = itemType === undefined ? convertValue(value, type) : convertToList(value, itemType);
        if (newValue !== null) {
            replace(conversion, newValue);
            return;
        }
        const isContainer = value.kind === "object" || value.kind === "list";
        const loss = isContainer ? `everything in it (${buildCount(value)})` : "its current value";
        const newName = itemType === undefined ? getFieldTypeLook(type).label : buildListName(itemType);
        askToLoseData({
            title: `Change ${getFieldTypeLook(getFieldType(value, shape)).label} to ${newName}?`,
            text: `This removes ${loss}.`,
            value,
            onChange: () => replace(conversion, buildFirstValue(type)),
        });
    }

    function askToLoseData({ title, text, value, onChange }: LossQuestion): void {
        question = {
            title,
            text,
            choices: [{ label: "Change", answer: "change", variant: "destructive" }],
            onAnswer: (answer) => {
                question = null;
                if (answer === null) {
                    focusValue(value.id);
                    return;
                }
                onChange();
            },
        };
    }

    function replace(conversion: Conversion, newValue: JsonValue): void {
        const { value, type, itemType, list } = conversion;
        const { id } = value;
        if (newValue.kind === "object" || newValue.kind === "list") {
            openIds.add(id);
        }
        onEdit((document) => {
            const mixed = list === undefined ? document : makeMixedList(document, list.id);
            const retyped = newValue === value ? mixed : retypeValue(mixed, id, newValue);
            const isList = itemType !== undefined;
            return fillNew(isList ? setItemType(retyped, id, itemType) : setFieldType(retyped, id, type), id);
        });
        void finish(conversion);
    }

    // an ID in a template would be the same in every copy
    function fillNew(document: JastriDocument, id: number): JastriDocument {
        return template === undefined ? fillIdentifiers(document, id) : document;
    }

    async function finish({ value, type }: Conversion): Promise<void> {
        const { id } = value;
        // a null has no box, a root has no heading and no row
        await focusFirst(`value-${id}`, `heading-${id}`, `row-${id}`, `add-${id}`, `type-${id}`);
        if (type === "choice") {
            onOpenSettings(id); // for its options
        }
    }

    function focusValue(id: number): void {
        void focusFirst(`row-${id}`, `value-${id}`, `add-${id}`);
    }

    function toggleTypeMenu(): void {
        typeMenuAnchor = typeMenuAnchor === null ? document.getElementById(`type-${root.id}`) : null;
    }

    function isFixedField(id: number): boolean {
        return isLocked && findParent(root, id)?.kind === "object";
    }

    async function copyRow(id: number, command: "cut" | "copy" | "copyValue"): Promise<void> {
        const text = buildClipboardText({ root, schema }, id, indentation, command === "copyValue") ?? "";
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            toast("Could not copy to the clipboard."); // a cut row would be lost
            return;
        }
        if (command === "cut") {
            remove(id);
        }
    }

    async function pasteFromMenu(id: number): Promise<void> {
        const text = await onReadClipboard();
        paste(
            text,
            findPlaceBelow(root, id, (otherId) => clipboard.openRows.has(otherId)),
            id,
        );
    }

    function remove(id: number): void {
        const parent = findParent(root, id);
        if (parent !== undefined) {
            clipboard.openRows.get(parent.id)?.remove(id);
        }
    }

    // one undo step, and the row after the last one gets the focus
    function removeSelected(): void {
        if (selectedRows === null) {
            return;
        }
        const ids = findOuterIds(root, selectedRows.ids);
        const placedEntries = findPlacedEntries({ root, schema }, ids);
        const fieldIds = placedEntries
            .filter(({ container }) => container.kind === "object")
            .map(({ entry }) => entry.value.id);
        if (isLocked && fieldIds.length > 0) {
            showLockMessage();
            return;
        }
        const listIds = new Set(placedEntries.map(({ container }) => container.id));
        const last = placedEntries[placedEntries.length - 1];
        const siblings: readonly Entry[] =
            last.container.kind === "object" ? last.container.fields : last.container.items;
        const before = siblings.slice(0, last.index).filter(({ value }) => !ids.has(value.id));
        const neighbor = siblings.at(last.index + 1) ?? before.at(-1);
        onSelectRows(null);
        onEdit((document) => {
            // a locked list without items could not get a type again
            const kept = isLocked ? [...listIds].reduce(keepItemKind, document) : document;
            return removeEntries(kept, ids);
        }, buildVisit());
        void focusFirst(...(neighbor === undefined ? [] : [`row-${neighbor.value.id}`]), `add-${last.container.id}`);
        if (fieldIds.length > 0) {
            onFieldsSettled(fieldIds);
        }
    }

    function insertBeside(id: number, side: RowSide): void {
        const place = findPlaceBeside(root, id, side);
        if (place === undefined) {
            return;
        }
        if (clipboard.openRows.get(place.containerId)?.takesNew() !== true) {
            showLockMessage();
            return;
        }
        void rowInsert?.ask(place);
    }

    function drop(id: number, { containerId, index }: PastePlace): void {
        const rows = clipboard.openRows.get(containerId);
        const parent = findParent(root, id);
        if (parent?.id === containerId) {
            rows?.move(id, index);
            return;
        }
        if (parent !== undefined) {
            clipboard.openRows.get(parent.id)?.forget(id);
        }
        rows?.receive(id, index);
    }

    // text that is not JSON can be corrected first
    function paste(text: string, place: PastePlace | undefined, rowId: number | null): void {
        const rows = place === undefined ? undefined : clipboard.openRows.get(place.containerId);
        if (place === undefined || rows === undefined) {
            return; // the root is a primitive value
        }
        if (!rows.takesNew()) {
            showLockMessage();
            return;
        }
        if (text.trim() === "") {
            toast("The clipboard holds no text.");
            return;
        }
        let clip: Clip;
        try {
            clip = readClipboardText(text);
        } catch (error) {
            if (!(error instanceof JsonError)) {
                throw error;
            }
            pasteRequest = {
                text,
                onPaste: (pasted) => rows.paste(place.index, pasted),
                onCancel: () => void focusFirst(`row-${rowId}`, `add-${place.containerId}`),
            };
            return;
        }
        rows.paste(place.index, clip);
    }

    // a box keeps its own cut, copy, and paste
    function isForRows({ defaultPrevented, target }: Event): boolean {
        const taken = `input:not([type=checkbox]), textarea, ${OWN_KEYS}`;
        return !defaultPrevented && !isInert() && target instanceof Element && target.closest(taken) === null;
    }

    // while the JSON holds a draft
    function isInert(): boolean {
        return form.closest("[inert]") !== null;
    }

    function runCopy(event: ClipboardEvent): void {
        const isTextSelected = window.getSelection()?.isCollapsed === false;
        if (selectedId === null || isTextSelected || !isForRows(event)) {
            return;
        }
        if (selectedRows !== null) {
            event.preventDefault();
            showOneRowMessage();
            return;
        }
        if (event.type === "cut" && isFixedField(selectedId)) {
            event.preventDefault();
            showLockMessage();
            return;
        }
        const text = buildClipboardText({ root, schema }, selectedId, indentation);
        if (text === undefined) {
            return; // a missing field
        }
        event.preventDefault();
        event.clipboardData?.setData("text/plain", text);
        if (event.type === "cut") {
            remove(selectedId);
        }
    }

    function runPaste(event: ClipboardEvent): void {
        if (!isForRows(event)) {
            return;
        }
        event.preventDefault();
        paste(event.clipboardData?.getData("text/plain") ?? "", findPlace(event.target), selectedId);
    }

    // below the selected row. Without one, at the end of the object or list of an Add button, or of the root
    function findPlace(target: EventTarget | null): PastePlace | undefined {
        const button = target instanceof Element ? target.closest("[data-container]") : null;
        const end = button ?? document.querySelector(`#row-${selectedId}[data-container]`);
        if (selectedId !== null && end === null) {
            return findPlaceBelow(root, selectedId, (id) => clipboard.openRows.has(id));
        }
        const containerId = Number(end?.getAttribute("data-container") ?? root.id);
        const container = findValue(root, containerId);
        return container?.kind === "object" || container?.kind === "list" ? findPlaceAtEnd(container) : undefined;
    }

    // null for a field that its object lacks, which has no menu
    function findMenuRowId({ target }: Event): number | null {
        const row = target instanceof Element ? target.closest("[id^=row-], [data-handle-of]") : null;
        const id = Number(row?.getAttribute("data-handle-of") ?? row?.id.slice("row-".length));
        return row !== null && findParent(root, id) !== undefined ? id : null;
    }

    function isTyping(event: Event): boolean {
        const box = findTextBox(event);
        return box !== null && box === document.activeElement;
    }

    // the name and the value fill most of a row, so a right-click must not go into their boxes
    function keepFocus(event: MouseEvent): void {
        const isRightClick = event.button === 2 || (IS_MAC && event.ctrlKey);
        if (isRightClick && !isTyping(event) && findMenuRowId(event) !== null) {
            event.preventDefault();
        }
    }

    function runRightClick(event: MouseEvent): void {
        const id = findMenuRowId(event);
        if (id === null || isTyping(event)) {
            return;
        }
        event.preventDefault();
        void openRowMenu(id, buildMenuPoint(event));
    }

    async function openRowMenu(id: number, point: MenuPoint): Promise<void> {
        const parent = findParent(root, id);
        if (parent === undefined) {
            return;
        }
        activateRow(id);
        await focusFirst(`row-${id}`);
        clipboard.openRows.get(parent.id)?.openMenu(id, point);
    }

    // the other selected rows stay selected
    function activateRow(id: number): void {
        if (selectedRows?.ids.has(id) === true) {
            onSelectRows({ ...selectedRows, activeId: id });
        }
    }

    // a drag, a box, or a heading must not get the press
    function pressRow(event: PointerEvent): void {
        isSelecting = false;
        const id = findMenuRowId(event);
        if (event.button !== 0 || id === null) {
            return;
        }
        const isAdding = IS_MAC ? event.metaKey : event.ctrlKey; // Ctrl+click is a right-click on a Mac
        if ((!isAdding && !event.shiftKey) || isTyping(event)) {
            const menuButton = "[id^=menu-], [data-handle-of]";
            const opensMenu = event.target instanceof Element && event.target.closest(menuButton) !== null;
            if (opensMenu && selectedRows?.ids.has(id) === true) {
                activateRow(id);
            } else {
                onSelectRows(null);
            }
            return;
        }
        event.stopPropagation();
        isSelecting = true;
        if (event.shiftKey) {
            selectUpTo(id);
            return;
        }
        const isInFile = selectedId !== null && findParent(root, selectedId) !== undefined;
        const selection = toggleRow(selectedRows?.ids ?? new Set(isInFile ? [selectedId] : []), id);
        onSelectRows(selection);
        document.getElementById(`row-${selection.activeId}`)?.focus({ preventScroll: true });
    }

    // a click of the keyboard has no detail
    function blockClick(event: MouseEvent): void {
        if (isSelecting && (event.type !== "click" || event.detail > 0)) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    function selectUpTo(id: number): void {
        onSelectRows(selectRange(findShownRowIds(), selectedRows?.anchorId ?? selectedId, id));
        document.getElementById(`row-${id}`)?.focus({ preventScroll: true });
    }

    // without the rows of missing fields
    function findShownRowIds(): readonly number[] {
        const rows = form.querySelectorAll("[id^=row-]:not([data-container])");
        return Array.from(rows, ({ id }) => Number(id.slice("row-".length)));
    }

    function showOneRowMessage(): void {
        toast("This works on one row at a time.", { id: "one-row" });
    }

    // a stop is what the arrow keys move between: a row, or a button at the end of rows
    function followFocus({ target }: FocusEvent): void {
        const isRow = target instanceof Element && target.closest("[id^=row-]") !== null;
        if (!isRow) {
            onSelect(null);
            return;
        }
        // typing in a box changes only one of them
        if (!target.matches("[id^=row-], [id^=menu-]")) {
            onSelectRows(null);
        }
    }

    // keys of several selected rows. All others go to the active one
    function runSelectedRowsKey(event: KeyboardEvent): void {
        const { target, key } = event;
        const isOnRow = target instanceof Element && target.matches("[id^=row-], [id^=menu-]");
        if (selectedRows === null || !isOnRow || event.isComposing) {
            return;
        }
        const command = findCommand("row", event);
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (command === "openMenu" || (command === null && !isPlain)) {
            return;
        }
        if (command === null && key !== "Escape" && key !== "Delete") {
            if (target.matches("[id^=row-]") && ROW_KEYS.includes(key)) {
                onSelectRows(null);
            }
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (command !== null) {
            showOneRowMessage();
        } else if (key === "Escape") {
            onSelectRows(null);
            document.getElementById(`row-${selectedId}`)?.focus({ preventScroll: true });
        } else if (!event.repeat) {
            removeSelected(); // a held key would clear the whole object
        }
    }

    function runKey(event: KeyboardEvent): void {
        const { target } = event;
        if (event.defaultPrevented || event.isComposing || isInert() || !(target instanceof Element)) {
            return;
        }
        if (target.closest(OWN_KEYS) !== null) {
            return;
        }
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (isPlain && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            runArrow(event, target);
            return;
        }
        const isExtending = event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
        if (isExtending && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            extendSelection(event, target);
            return;
        }
        runSelectedRowKey(event, target);
    }

    // one row further from the one where the range started, or back to it
    function extendSelection(event: KeyboardEvent, target: Element): void {
        const rowIds = findShownRowIds();
        const index = rowIds.findIndex((id) => id === selectedId);
        if (index === -1 || target.matches("input:not([type=checkbox]), textarea")) {
            return; // selects text
        }
        event.preventDefault(); // no scrolling
        const nextId = rowIds.at(Math.max(index + (event.key === "ArrowDown" ? 1 : -1), 0));
        if (nextId !== undefined) {
            selectUpTo(nextId);
            document.getElementById(`row-${nextId}`)?.scrollIntoView({ block: "nearest" });
        }
    }

    function runArrow(event: KeyboardEvent, target: Element): void {
        if (target.matches("input:not([type=checkbox]), textarea")) {
            return; // moves the caret
        }
        const stops = [...form.querySelectorAll<HTMLElement>("[data-stop]")];
        if (stops.length === 0) {
            return;
        }
        event.preventDefault(); // no scrolling
        const current = target.closest("[data-stop]") ?? document.getElementById(`row-${selectedId}`);
        const index = stops.findIndex((stop) => stop === current);
        const isDown = event.key === "ArrowDown";
        const next = index === -1 ? stops.at(isDown ? 0 : -1) : stops[index + (isDown ? 1 : -1)];
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: "nearest" });
    }

    // the selected row takes its keys while the focus is elsewhere, such as on the Undo button
    function runSelectedRowKey(event: KeyboardEvent, target: Element): void {
        const isLeaving = event.key === "Escape" && selectedRows !== null;
        const isRowKey = target === document.body && (ROW_KEYS.includes(event.key) || isLeaving);
        if (!isRowKey && findCommand("row", event) === null) {
            return;
        }
        const row = document.getElementById(`row-${selectedId}`);
        if (row === null || row.contains(target)) {
            return;
        }
        event.preventDefault();
        row.focus();
        const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
        row.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, ctrlKey, metaKey, shiftKey, bubbles: true }));
    }
</script>

<svelte:window onkeydown={runKey} oncopy={runCopy} oncut={runCopy} onpaste={runPaste} />

<!-- a container at every level, so a long name can take the width of its row -->
<div
    bind:this={form}
    role="presentation"
    class="@container relative isolate mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]"
    onfocusin={followFocus}
    onpointerdowncapture={pressRow}
    onmousedowncapture={blockClick}
    onclickcapture={blockClick}
    onkeydowncapture={runSelectedRowsKey}
    onmousedown={keepFocus}
    oncontextmenu={runRightClick}
>
    {#if root.kind === "object" || root.kind === "list"}
        <!-- another root is another file, start at its first rows -->
        {#key root.id}
            <div class={ROW_GRID} data-rows>
                <EntryRows
                    container={root}
                    shape={rootShape}
                    isShared={false}
                    isRoot
                    {isLocked}
                    {templates}
                    {itemShapes}
                    {openIds}
                    {selectedId}
                    {selectedRows}
                    {problemMarks}
                    {searchQuery}
                    {clipboard}
                    {onSelect}
                    onInsert={insertBeside}
                    onConvert={convert}
                    {onEdit}
                    {onExtendTemplate}
                    {onEditCopies}
                    {onOpenSettings}
                    {onOpenTemplate}
                    {onFieldsSettled}
                    onRemoveSelected={removeSelected}
                    {systemAccess}
                    isDefault={template !== undefined}
                    templateObject={template !== undefined && root.kind === "object" ? root : undefined}
                    templateName={template?.name}
                    takesUnique={template !== undefined}
                />
            </div>
        {/key}
        <RowDrag
            {root}
            {openIds}
            {page}
            takesDrop={(containerId, value) => clipboard.openRows.get(containerId)?.takesDrop(value) ?? false}
            isMenuOpen={(containerId, id) => clipboard.openRows.get(containerId)?.isMenuOpen(id) ?? false}
            onOpenMenu={(id, point) => void openRowMenu(id, point)}
            onPickUp={() => onSelectRows(null)}
            onDrop={drop}
        />
        <RowInsert bind:this={rowInsert} {root} {openIds} openRows={clipboard.openRows} />
    {:else}
        {#snippet typeButton()}
            <div class="flex h-7 items-center">
                <TypeButton
                    id={`type-${root.id}`}
                    type={getFieldType(root, rootShape)}
                    rowLabel="Value"
                    {isLocked}
                    isOpen={typeMenuAnchor !== null}
                    isTabStop
                    onclick={toggleTypeMenu}
                />
            </div>
        {/snippet}
        <div class={ROW_GRID}>
            <ValueRow
                label="Value"
                isItem={false}
                isDefault={false}
                value={root}
                type={getFieldType(root, rootShape)}
                shape={rootShape}
                isSelected={false}
                {searchQuery}
                {isLocked}
                onChange={(newValue, visit) => onEdit((document) => replaceValue(document, root.id, newValue), visit)}
                onOpenSettings={() => onOpenSettings(root.id)}
                {systemAccess}
                actions={typeButton}
            />
        </div>
        <Menu
            anchor={typeMenuAnchor}
            groups={[
                buildTypeItems(root, rootShape, templates, false, false, (type, itemType) => {
                    convert({ value: root, shape: rootShape, type, itemType });
                }),
            ]}
            onClose={() => (typeMenuAnchor = null)}
        />
    {/if}
</div>

<QuestionDialog {question} />
<PasteDialog request={pasteRequest} onClose={() => (pasteRequest = null)} />
