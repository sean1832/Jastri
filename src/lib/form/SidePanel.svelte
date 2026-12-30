<script lang="ts">
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import type { Edit } from "../document/edits";
    import type { IdentifierStyle } from "../document/identifier-text";
    import type { Content } from "../document/shape-home";
    import type { Template } from "../document/template";
    import type { JsonValue } from "../document/value";
    import { getFieldType, getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";
    import FieldSettingsForm from "./FieldSettingsForm.svelte";
    import { focusFirst } from "./focus";
    import { buildListName, getItemType } from "./item-type";
    import { findSelectedValue } from "./selected-value";
    import type { SelectedValue } from "./selected-value";
    import SettingsForm from "./SettingsForm.svelte";

    interface Props {
        /** Values and settings on screen. */
        content: Content;
        /** Template that the values belong to. Undefined for the data. */
        template?: Template;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Whether the settings can be changed. */
        isDisabled: boolean;
        /** Width in pixels. */
        width: number;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives the id of a value in an ID field, and the new style of the field. */
        onChangeIdentifierStyle: (valueId: number, style: IdentifierStyle) => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
    }

    const MIN_WIDTH_PIXELS = 220;
    const MAX_WIDTH_PIXELS = 480;

    let { content, template, selectedId, isDisabled, width, onEdit, onChangeIdentifierStyle, onResize }: Props =
        $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window

    // a root that is a primitive value has no row to select
    const shownId = $derived(
        content.root.kind === "object" || content.root.kind === "list" ? selectedId : content.root.id,
    );
    const selected = $derived(shownId === null ? undefined : findSelectedValue(content, shownId, template));

    const type = $derived(selected && findType(selected));
    const hasSettings = $derived(
        selected?.field !== undefined || (type !== undefined && getFieldTypeLook(type).settings !== undefined),
    );
    const typeName = $derived.by(() => {
        if (selected === undefined || type === undefined) {
            return "";
        }
        const { value, shape } = selected;
        if (value.kind === "list") {
            return buildListName(getItemType(value, shape, content.schema.templates));
        }
        return getFieldTypeLook(type).label;
    });

    function findType({ value, shape }: SelectedValue): FieldType {
        return isClearedNumber(value) ? "number" : getFieldType(value, shape);
    }

    // a cleared number is a null. It stays a number while its box or its settings have the focus
    function isClearedNumber({ kind, id }: JsonValue): boolean {
        const focusedId = document.activeElement?.id ?? "";
        return kind === "null" && (focusedId === `value-${id}` || focusedId.startsWith(`settings-${id}-`));
    }

    // a null is often a cleared number
    function isComparable({ kind }: JsonValue): boolean {
        return kind === "text" || kind === "number" || kind === "null";
    }

    function resize(newWidth: number): void {
        draggedWidth = null;
        onResize(newWidth);
    }

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "Escape" || event.isComposing || shownId === null) {
            return;
        }
        event.preventDefault();
        void focusFirst(`row-${shownId}`, `value-${shownId}`);
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    aria-label="Side panel"
    class="bg-sidebar text-sidebar-foreground border-sidebar-border relative min-w-55 border-l"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <ResizeHandle
        label="Width of the side panel"
        width={shownWidth}
        minWidth={MIN_WIDTH_PIXELS}
        maxWidth={MAX_WIDTH_PIXELS}
        onDrag={(newWidth) => (draggedWidth = newWidth)}
        onResize={resize}
    />
    <div class="h-full overflow-auto px-4 py-3.5" inert={isDisabled}>
        {#if shownId === null}
            <p class="text-muted-foreground">Select a field to see its settings.</p>
        {:else if selected === undefined || type === undefined}
            <p class="text-muted-foreground">This field is not in the file.</p>
        {:else}
            <h2 class="text-accent-foreground text-base font-semibold wrap-anywhere">{selected.name}</h2>
            <p class="text-muted-foreground wrap-anywhere">{typeName}</p>
            {#if content.schema.isLocked}
                {#if selected.field?.description !== undefined}
                    <p class="mt-4 wrap-anywhere whitespace-pre-line">{selected.field.description}</p>
                {/if}
                <p class="text-muted-foreground mt-4">The structure is locked.</p>
            {:else}
                {#key selected.value.id}
                    <div class="mt-4 grid gap-3">
                        {#if selected.field !== undefined}
                            <FieldSettingsForm
                                valueId={selected.value.id}
                                field={selected.field}
                                takesUnique={selected.isItemField === true && isComparable(selected.value)}
                                {onEdit}
                            />
                        {/if}
                        <SettingsForm
                            valueId={selected.value.id}
                            {type}
                            shape={selected.shape}
                            {onEdit}
                            onChangeIdentifierStyle={(style) => onChangeIdentifierStyle(selected.value.id, style)}
                        />
                        {#if !hasSettings}
                            <p class="text-muted-foreground">No settings for this type.</p>
                        {:else if selected.reach !== undefined}
                            <p class="text-muted-foreground text-xs wrap-anywhere">{selected.reach}</p>
                        {/if}
                    </div>
                {/key}
            {/if}
        {/if}
    </div>
</aside>
