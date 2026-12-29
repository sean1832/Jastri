<script lang="ts">
    import Menu from "../controls/Menu.svelte";
    import type { Edit } from "../document/edits";
    import type { Shape } from "../document/shape";
    import type { Template } from "../document/template";
    import { attachToTemplate, detachFromTemplate, makeTemplate } from "../document/template-edits";
    import { findMatchingTemplates } from "../document/template-match";
    import type { Entry } from "../document/value";
    import type { FieldType } from "./field-types";
    import { focusFirst } from "./focus";
    import type { ItemType } from "./item-type";
    import type { RowClipboard } from "./row-clipboard";
    import type { RowPopupSet } from "./row-popup.svelte";
    import RowMenu from "./RowMenu.svelte";
    import SettingsForm from "./SettingsForm.svelte";
    import TemplateForm from "./TemplateForm.svelte";
    import { buildTypeItems } from "./type-items";

    interface RowDetails {
        /** Name of the value. */
        readonly label: string;
        readonly type: FieldType;
        /** Settings of the value. */
        readonly shape: Shape;
        /** Whether the value follows a template. */
        readonly isFollowing: boolean;
        /** Name of the template that the value or its items follow. Undefined for none. */
        readonly linkedTemplateName?: string;
        /** Whether the template around the value does not have the field. */
        readonly isExtra: boolean;
        /** Name of the menu entry that adds the extra fields to the template. Undefined without any. */
        readonly updateLabel?: string;
        /** Name of the menu entry that edits the field in every copy of its template. Undefined where that is not possible. */
        readonly copiesLabel?: string;
    }

    interface Props {
        /** Which of the menus and forms are open, and for which row. */
        popups: RowPopupSet;
        /** All fields or items of the group or list. */
        entries: readonly Entry[];
        /** Templates of the file. */
        templates: readonly Template[];
        /** Whether the rows are items of a list. */
        isList: boolean;
        /** Whether other values share the settings of a row, as in a list of one type. */
        isShared: boolean;
        /** Whether the user is asked how far a change of type goes, as in a list of one type. */
        isAsking: boolean;
        /** What the menus and forms show of the row at a place in the group or list. */
        getDetails: (index: number) => RowDetails;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Add the extra fields inside a value to its template. */
        onUpdateTemplate: (entry: Entry) => void;
        /** Add an extra field to the template around it. */
        onAddToTemplate: (entry: Entry) => void;
        /** Edit a field in every copy of its template. */
        onEditCopies: (id: number) => void;
        /** Show the template that a value or its items follow. */
        onOpenTemplate: (entry: Entry) => void;
        onRename: (id: number) => void;
        /** Receives the picked type, and the picked item type of a list. */
        onConvert: (entry: Entry, type: FieldType, itemType?: ItemType) => void;
        /** Cut, copy, and paste for the rows. */
        clipboard: RowClipboard;
        onDuplicate: (index: number) => void;
        /** Receives -1 for up, 1 for down. */
        onMove: (index: number, step: -1 | 1) => void;
        onRemove: (index: number) => void;
    }

    let {
        popups,
        entries,
        templates,
        isList,
        isShared,
        isAsking,
        getDetails,
        onEdit,
        onUpdateTemplate,
        onAddToTemplate,
        onEditCopies,
        onOpenTemplate,
        onRename,
        onConvert,
        clipboard,
        onDuplicate,
        onMove,
        onRemove,
    }: Props = $props();

    const menuIndex = $derived(findIndex(popups.menu.valueId));
    const typeMenuIndex = $derived(findIndex(popups.typeMenu.valueId));
    const settingsIndex = $derived(findIndex(popups.settings.valueId));
    const menuDetails = $derived(menuIndex === -1 ? null : getDetails(menuIndex));
    const settingsDetails = $derived(settingsIndex === -1 ? null : getDetails(settingsIndex));

    const matchingTemplates = $derived.by(() => {
        if (menuDetails === null || menuDetails.isFollowing) {
            return [];
        }
        return findMatchingTemplates(entries[menuIndex].value, templates);
    });

    const typeItems = $derived.by(() => {
        if (typeMenuIndex === -1) {
            return [];
        }
        const entry = entries[typeMenuIndex];
        const { shape } = getDetails(typeMenuIndex);
        return buildTypeItems(entry.value, shape, templates, isShared, isAsking, (type, itemType) => {
            onConvert(entry, type, itemType);
        });
    });

    function findIndex(id: number | null): number {
        return id === null ? -1 : entries.findIndex((entry) => entry.value.id === id);
    }

    function moveFromMenu(step: -1 | 1): void {
        document.getElementById(`menu-${entries[menuIndex].value.id}`)?.focus(); // the closing menu still has it
        onMove(menuIndex, step);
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

{#if menuDetails !== null}
    <RowMenu
        anchor={popups.menu.anchor}
        value={entries[menuIndex].value}
        type={menuDetails.type}
        shape={menuDetails.shape}
        {templates}
        isItem={isList}
        {isShared}
        {isAsking}
        isFollowing={menuDetails.isFollowing}
        linkedTemplateName={menuDetails.linkedTemplateName}
        isExtra={menuDetails.isExtra}
        updateLabel={menuDetails.updateLabel}
        isFirst={menuIndex === 0}
        isLast={menuIndex === entries.length - 1}
        onClose={() => popups.menu.close()}
        onRename={() => onRename(entries[menuIndex].value.id)}
        onConvert={(type, itemType) => onConvert(entries[menuIndex], type, itemType)}
        onOpenSettings={() => popups.settings.open(entries[menuIndex].value.id)}
        copiesLabel={menuDetails.copiesLabel}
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
        onDuplicate={() => onDuplicate(menuIndex)}
        onMove={moveFromMenu}
        onRemove={() => onRemove(menuIndex)}
    />
{/if}

{#if typeMenuIndex !== -1}
    <Menu anchor={popups.typeMenu.anchor} groups={[typeItems]} onClose={() => popups.typeMenu.close()} />
{/if}

{#if settingsDetails !== null && popups.settings.anchor !== null}
    <SettingsForm
        anchor={popups.settings.anchor}
        valueId={entries[settingsIndex].value.id}
        label={settingsDetails.label}
        type={settingsDetails.type}
        shape={settingsDetails.shape}
        {isShared}
        {onEdit}
        onEscape={() => void focusFirst(`row-${popups.settings.valueId}`)}
        onClose={() => popups.settings.close()}
    />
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
