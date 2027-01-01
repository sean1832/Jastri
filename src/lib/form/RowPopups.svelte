<script lang="ts">
    import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
    import Trash2Icon from "@lucide/svelte/icons/trash-2";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/MenuEntries.svelte";
    import type { Edit } from "../document/edits";
    import type { Template } from "../document/template";
    import { attachToTemplate, detachFromTemplate, makeTemplate } from "../document/template-edits";
    import { findMatchingTemplates } from "../document/template-match";
    import type { Entry } from "../document/value";
    import {
        findCopiesLabel,
        findEntryTemplate,
        findEntryType,
        findLinkedTemplate,
        findUpdateLabel,
        isExtraField,
        resolveEntryShape,
    } from "./entry-settings";
    import type { EntryHolder } from "./entry-settings";
    import type { FieldType } from "./field-types";
    import type { RowSide } from "./insert-place";
    import { focusFirst } from "./focus";
    import { getItemType } from "./item-type";
    import type { ItemType } from "./item-type";
    import type { RowClipboard } from "./row-clipboard";
    import type { RowPopupSet } from "./row-popup.svelte";
    import type { ShownSelection } from "./row-selection";
    import RowMenu from "./RowMenu.svelte";
    import TemplateForm from "./TemplateForm.svelte";
    import { buildTypeItems } from "./type-items";

    interface Props {
        /** Which of the menus and forms are open, and for which row. */
        popups: RowPopupSet;
        /** Rows that are selected together. Null for fewer than two. */
        selectedRows: ShownSelection | null;
        /** Object or list of the rows. */
        holder: EntryHolder;
        /** Ids of the open objects and lists. */
        openIds: ReadonlySet<number>;
        /** Whether the structure is locked. */
        isLocked: boolean;
        /** Whether other values share the settings of a row, as in a list of one type. */
        isShared: boolean;
        /** Whether the user is asked how far a change of type goes, as in a list of one type. */
        isAsking: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Add the extra fields inside a value to its template. */
        onUpdateTemplate: (entry: Entry) => void;
        /** Add an extra field to the template around it. */
        onAddToTemplate: (entry: Entry) => void;
        /** Edit a field in every copy of its template. */
        onEditCopies: (id: number) => void;
        /** Receives the id of the value whose settings to show. */
        onOpenSettings: (id: number) => void;
        /** Show the template that a value or its items follow. */
        onOpenTemplate: (entry: Entry) => void;
        onRename: (id: number) => void;
        /** Receives the picked type, and the picked item type of a list. */
        onConvert: (entry: Entry, type: FieldType, itemType?: ItemType) => void;
        /** Cut, copy, and paste for the rows. */
        clipboard: RowClipboard;
        /** Ask for the type of a new value beside the row of a value. */
        onInsert: (id: number, side: RowSide) => void;
        onDuplicate: (index: number) => void;
        /** Receives the place of the row and the one it goes to. */
        onMove: (index: number, target: number) => void;
        onRemove: (index: number) => void;
        /** Remove all selected rows. */
        onRemoveSelected: () => void;
    }

    let {
        popups,
        selectedRows,
        holder,
        openIds,
        isLocked,
        isShared,
        isAsking,
        onEdit,
        onUpdateTemplate,
        onAddToTemplate,
        onEditCopies,
        onOpenSettings,
        onOpenTemplate,
        onRename,
        onConvert,
        clipboard,
        onInsert,
        onDuplicate,
        onMove,
        onRemove,
        onRemoveSelected,
    }: Props = $props();

    const templates = $derived(holder.templates);
    const entries: readonly Entry[] = $derived(
        holder.container.kind === "object" ? holder.container.fields : holder.container.items,
    );
    const menuIndex = $derived(findIndex(popups.menu.valueId));
    const menuEntry = $derived(menuIndex === -1 ? undefined : entries[menuIndex]);
    const typeMenuIndex = $derived(findIndex(popups.typeMenu.valueId));

    const matchingTemplates = $derived.by(() => {
        if (menuEntry === undefined || findEntryTemplate(holder, menuEntry) !== undefined) {
            return [];
        }
        return findMatchingTemplates(menuEntry.value, templates);
    });

    // empty while the row of the menu is not one of several
    const selectedItems = $derived.by((): MenuItem[][] => {
        const { valueId } = popups.menu;
        if (valueId === null || selectedRows?.ids.has(valueId) !== true) {
            return [];
        }
        const settings: MenuItem = {
            label: "Settings",
            icon: SlidersHorizontalIcon,
            onSelect: () => onOpenSettings(valueId),
        };
        const remove: MenuItem = {
            label: `Remove ${selectedRows.countLabel}`,
            icon: Trash2Icon,
            hint: "Del",
            isDestructive: true,
            onSelect: onRemoveSelected,
        };
        return isLocked ? [[remove]] : [[settings], [remove]];
    });

    const typeItems = $derived.by(() => {
        if (typeMenuIndex === -1) {
            return [];
        }
        const entry = entries[typeMenuIndex];
        const shape = resolveEntryShape(holder, entry);
        return buildTypeItems(entry.value, shape, templates, isShared, isAsking, (type, itemType) => {
            onConvert(entry, type, itemType);
        });
    });

    function findIndex(id: number | null): number {
        return id === null ? -1 : entries.findIndex((entry) => entry.value.id === id);
    }

    // below an open object or list is inside it
    function canPasteBelow(entry: Entry): boolean {
        const { value } = entry;
        if (!isLocked) {
            return true;
        }
        if ((value.kind !== "object" && value.kind !== "list") || !openIds.has(value.id)) {
            return isAsking;
        }
        return value.kind === "list" && getItemType(value, resolveEntryShape(holder, entry), templates) !== "mixed";
    }

    function moveFromMenu(target: number): void {
        document.getElementById(`menu-${entries[menuIndex].value.id}`)?.focus(); // the closing menu still has it
        onMove(menuIndex, target);
    }

    async function insertBeside(side: RowSide): Promise<void> {
        const { id } = entries[menuIndex].value;
        await focusFirst(`row-${id}`); // gets the focus back when the user picks no type
        onInsert(id, side);
    }

    function copy(onCopy: (id: number) => void): void {
        const { id } = entries[menuIndex].value;
        onCopy(id);
        void focusFirst(`row-${id}`);
    }

    function detach(): void {
        const { id } = entries[menuIndex].value;
        onEdit((document) => detachFromTemplate(document, id));
        void focusFirst(`row-${id}`);
    }

    function attach(template: Template): void {
        const { id } = entries[menuIndex].value;
        onEdit((document) => attachToTemplate(document, id, template));
        void focusFirst(`row-${id}`);
    }

    function addTemplate(name: string): void {
        const sourceId = popups.templateForm.valueId;
        if (sourceId === null) {
            return;
        }
        onEdit((document) => makeTemplate(document, sourceId, name));
        void focusFirst(`row-${sourceId}`);
    }
</script>

{#if selectedItems.length > 0}
    <Menu anchor={popups.menu.anchor} groups={selectedItems} onClose={() => popups.menu.close()} />
{:else if menuEntry !== undefined}
    <RowMenu
        anchor={popups.menu.anchor}
        value={menuEntry.value}
        type={findEntryType(holder, menuEntry)}
        shape={resolveEntryShape(holder, menuEntry)}
        {templates}
        isItem={holder.container.kind === "list"}
        {isLocked}
        canPaste={canPasteBelow(menuEntry)}
        {isShared}
        {isAsking}
        isFollowing={findEntryTemplate(holder, menuEntry) !== undefined}
        linkedTemplateName={findLinkedTemplate(holder, menuEntry)?.name}
        isExtra={isExtraField(holder, menuEntry)}
        updateLabel={findUpdateLabel(holder, menuEntry)}
        canInsert={!isLocked || isAsking}
        isFirst={menuIndex === 0}
        isLast={menuIndex === entries.length - 1}
        onClose={() => popups.menu.close()}
        onRename={() => onRename(entries[menuIndex].value.id)}
        onConvert={(type, itemType) => onConvert(entries[menuIndex], type, itemType)}
        onOpenSettings={() => onOpenSettings(entries[menuIndex].value.id)}
        copiesLabel={findCopiesLabel(holder, menuEntry)}
        onUpdateTemplate={() => onUpdateTemplate(entries[menuIndex])}
        onAddToTemplate={() => onAddToTemplate(entries[menuIndex])}
        onEditCopies={() => onEditCopies(entries[menuIndex].value.id)}
        onOpenTemplate={() => onOpenTemplate(entries[menuIndex])}
        {matchingTemplates}
        onDetach={detach}
        onAttach={attach}
        onMakeTemplate={() => popups.templateForm.open(entries[menuIndex].value.id)}
        onCut={() => clipboard.onCut(entries[menuIndex].value.id)}
        onCopy={() => copy(clipboard.onCopy)}
        onCopyValue={() => copy(clipboard.onCopyValue)}
        onPaste={() => clipboard.onPaste(entries[menuIndex].value.id)}
        onInsert={(side) => void insertBeside(side)}
        onDuplicate={() => onDuplicate(menuIndex)}
        onMove={(step) => moveFromMenu(menuIndex + step)}
        onMoveToTop={() => moveFromMenu(0)}
        onMoveToBottom={() => moveFromMenu(entries.length - 1)}
        onRemove={() => onRemove(menuIndex)}
    />
{/if}

{#if typeMenuIndex !== -1}
    <Menu anchor={popups.typeMenu.anchor} groups={[typeItems]} onClose={() => popups.typeMenu.close()} />
{/if}

{#if popups.templateForm.anchor !== null}
    <TemplateForm
        anchor={popups.templateForm.anchor}
        {templates}
        onMake={addTemplate}
        onEscape={() => void focusFirst(`row-${popups.templateForm.valueId}`)}
        onClose={() => popups.templateForm.close()}
    />
{/if}
