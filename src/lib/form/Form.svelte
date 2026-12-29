<script lang="ts">
    import { onDestroy } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import { toast } from "svelte-sonner";
    import Menu from "../controls/Menu.svelte";
    import QuestionDialog from "../controls/QuestionDialog.svelte";
    import type { Question } from "../controls/QuestionDialog.svelte";
    import { findCopyFields, findDefaultValue, findFillableFields, findTemplateField } from "../document/copy-fields";
    import type { TemplateField } from "../document/copy-fields";
    import { findItems, retypeValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Schema } from "../document/schema";
    import { makeMixedList } from "../document/shape-home";
    import type { JsonValue } from "../document/value";
    import type { Conversion, TypedList } from "./conversion";
    import CopiesDialog from "./CopiesDialog.svelte";
    import { buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte";
    import { buildFirstValue, convertValue, getFieldType, getFieldTypeLook, setFieldType } from "./field-types";
    import { focusFirst } from "./focus";
    import {
        buildListName,
        changeItemType,
        convertToList,
        countItemLosses,
        getItemType,
        setItemType,
    } from "./item-type";
    import type { ItemType } from "./item-type";
    import { findRowCommand } from "./row-shortcuts";
    import SettingsForm from "./SettingsForm.svelte";
    import { buildTypeItems } from "./type-items";
    import TypeButton from "./TypeButton.svelte";
    import { buildUpdateMessage } from "./update-message";
    import ValueRow from "./ValueRow.svelte";

    interface Props {
        /** Root value of the file. */
        root: JsonValue;
        /** Templates and settings of the file. */
        schema: Schema;
        /** Ids of the open groups and lists. */
        openIds: SvelteSet<number>;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Receives null when the focus goes to an Add button, which is not a row. */
        onSelect: (id: number | null) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    /** A change that loses data, to confirm first. */
    interface LossQuestion {
        readonly title: string;
        readonly text: string;
        /** Value in the row that gets the focus back when the user cancels. */
        readonly value: JsonValue;
        readonly onChange: () => void;
    }

    /** A field to edit in every copy of its template. */
    interface CopiesView {
        readonly field: TemplateField;
        /** Whether it opens with only the copies that lack the field. */
        readonly isFiltered: boolean;
    }

    /** The message after a template got new fields. */
    interface UpdateToast {
        readonly id: string | number;
        /** First of the new fields. */
        readonly field: TemplateField;
    }

    const ROW_KEYS = ["Enter", " ", "ArrowLeft", "ArrowRight", "Delete"];

    let { root, schema, openIds, selectedId, onSelect, onEdit }: Props = $props();

    const { rootShape, templates, itemShapes } = $derived(schema);

    let form: HTMLElement;
    let question = $state.raw<Question | null>(null);
    // for a root that is a primitive value
    let typeMenuAnchor = $state.raw<HTMLElement | null>(null);
    let settingsAnchor = $state.raw<HTMLElement | null>(null);
    let copiesView = $state.raw<CopiesView | null>(null);
    let updateToast = $state.raw<UpdateToast | null>(null);

    const copiesTemplate = $derived(templates.find(({ key }) => key === copiesView?.field.templateKey));
    const copiesDefault = $derived(copiesView === null ? undefined : findDefaultValue(templates, copiesView.field));

    // undo may take a new field out of its template again
    $effect(() => {
        if (copiesView !== null && copiesDefault === undefined) {
            copiesView = null;
        }
        if (updateToast !== null && findDefaultValue(templates, updateToast.field) === undefined) {
            dismissUpdateToast();
        }
    });

    onDestroy(dismissUpdateToast); // its button needs this form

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
            onEdit((document) => changeItemType(document, list.id, itemType));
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
        const isContainer = value.kind === "group" || value.kind === "list";
        const loss = isContainer ? `everything in it (${buildSummary(value, false)})` : "its current value";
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
        if (newValue.kind === "group" || newValue.kind === "list") {
            openIds.add(id);
        }
        onEdit((document) => {
            const mixed = list === undefined ? document : makeMixedList(document, list.id);
            const retyped = newValue === value ? mixed : retypeValue(mixed, id, newValue);
            if (itemType !== undefined) {
                return setItemType(retyped, id, itemType);
            }
            return setFieldType(retyped, id, type);
        });
        void finish(conversion);
    }

    async function finish({ value, type, onOpenSettings }: Conversion): Promise<void> {
        const { id } = value;
        // a null has no box, a root has no heading and no row
        await focusFirst(`value-${id}`, `heading-${id}`, `row-${id}`, `add-${id}`, `type-${id}`);
        if (type === "choice") {
            onOpenSettings(); // for its options
        }
    }

    function focusValue(id: number): void {
        void focusFirst(`row-${id}`, `value-${id}`, `add-${id}`);
    }

    // tells how many copies now lack the new fields, and offers to fill them in
    function extendTemplate(edit: Edit, valueIds: readonly number[]): void {
        const newFields = valueIds.flatMap((id) => findTemplateField({ root, schema }, id) ?? []);
        onEdit(edit);
        const template = templates.find(({ key }) => key === newFields.at(0)?.templateKey);
        const lackingIds = new Set<number>();
        for (const field of newFields) {
            for (const { copyId, value } of findCopyFields({ root, schema }, field)) {
                if (value === undefined) {
                    lackingIds.add(copyId);
                }
            }
        }
        if (template === undefined || lackingIds.size === 0) {
            return;
        }
        dismissUpdateToast();
        const names = newFields.map(({ keys }) => keys.join(" > "));
        // a new group is filled in through the fields inside it, a new list not at all
        const fillable = findFillableFields(template, templates).find((field) => {
            return newFields.some(({ keys }) => keys.every((key, index) => key === field.keys[index]));
        });
        const id = toast(buildUpdateMessage(names, template.name, lackingIds.size), {
            action: fillable && {
                label: "Fill in",
                onClick: () => {
                    copiesView = { field: fillable, isFiltered: true };
                },
            },
        });
        updateToast = { id, field: newFields[0] };
    }

    function dismissUpdateToast(): void {
        if (updateToast !== null) {
            toast.dismiss(updateToast.id);
            updateToast = null;
        }
    }

    function editCopies(valueId: number): void {
        const field = findTemplateField({ root, schema }, valueId);
        copiesView = field === undefined ? null : { field, isFiltered: false };
    }

    function closeCopies(): void {
        copiesView = null;
        void focusFirst(`row-${selectedId}`);
    }

    function openRootSettings(): void {
        settingsAnchor = document.getElementById(`type-${root.id}`);
    }

    function toggleTypeMenu(): void {
        typeMenuAnchor = typeMenuAnchor === null ? document.getElementById(`type-${root.id}`) : null;
    }

    // a stop is what the arrow keys move between: a row, or a button at the end of rows
    function clearSelection(event: FocusEvent): void {
        const isRow = event.target instanceof Element && event.target.closest("[id^=row-]") !== null;
        if (!isRow) {
            onSelect(null);
        }
    }

    function runKey(event: KeyboardEvent): void {
        const { target } = event;
        if (event.defaultPrevented || event.isComposing || !(target instanceof Element)) {
            return;
        }
        if (target.closest("[role=menu], [role=dialog], [role=alertdialog]") !== null) {
            return;
        }
        const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (isPlain && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            runArrow(event, target);
            return;
        }
        runSelectedRowKey(event, target);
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
        const isRowKey = target === document.body && ROW_KEYS.includes(event.key);
        if (!isRowKey && findRowCommand(event) === null) {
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

<svelte:window onkeydown={runKey} />

<!-- a container at every level, so a long name can take the width of its row -->
<div
    bind:this={form}
    role="presentation"
    class="@container mx-auto max-w-[900px] px-9.5 pt-6 pb-[45vh]"
    onfocusin={clearSelection}
>
    {#if root.kind === "group" || root.kind === "list"}
        <!-- another root is another file, start at its first rows -->
        {#key root.id}
            <EntryRows
                container={root}
                shape={rootShape}
                isShared={false}
                isRoot
                {templates}
                {itemShapes}
                {openIds}
                {selectedId}
                {onSelect}
                onConvert={convert}
                {onEdit}
                onExtendTemplate={extendTemplate}
                onEditCopies={editCopies}
            />
        {/key}
    {:else}
        {#snippet typeButton()}
            <TypeButton
                id={`type-${root.id}`}
                type={getFieldType(root, rootShape)}
                rowLabel="Value"
                isOpen={typeMenuAnchor !== null}
                isTabStop
                onclick={toggleTypeMenu}
            />
        {/snippet}
        <ValueRow
            label="Value"
            isItem={false}
            value={root}
            type={getFieldType(root, rootShape)}
            shape={rootShape}
            isSelected={false}
            {onEdit}
            onOpenSettings={openRootSettings}
            actions={typeButton}
        />
        <Menu
            anchor={typeMenuAnchor}
            groups={[
                buildTypeItems(root, rootShape, templates, false, false, (type, itemType) => {
                    convert({ value: root, shape: rootShape, type, itemType, onOpenSettings: openRootSettings });
                }),
            ]}
            onClose={() => (typeMenuAnchor = null)}
        />
        {#if settingsAnchor !== null}
            <SettingsForm
                anchor={settingsAnchor}
                valueId={root.id}
                label="Value"
                type={getFieldType(root, rootShape)}
                shape={rootShape}
                isShared={false}
                {onEdit}
                onEscape={() => void focusFirst(`value-${root.id}`)}
                onClose={() => (settingsAnchor = null)}
            />
        {/if}
    {/if}
</div>

<QuestionDialog {question} />
{#if copiesView !== null && copiesTemplate !== undefined && copiesDefault !== undefined}
    <CopiesDialog
        {root}
        {schema}
        template={copiesTemplate}
        field={copiesView.field}
        defaultValue={copiesDefault}
        isFilteredFirst={copiesView.isFiltered}
        onPickField={(field) => (copiesView = { field, isFiltered: false })}
        {onEdit}
        onClose={closeCopies}
    />
{/if}
