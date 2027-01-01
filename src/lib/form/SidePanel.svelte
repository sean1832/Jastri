<script lang="ts">
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import { isComparable } from "../document/checks";
    import type { Edit } from "../document/edits";
    import type { PathStyle } from "../document/file-path-text";
    import type { IdentifierStyle } from "../document/identifier-text";
    import type { Content } from "../document/shape-home";
    import type { Template } from "../document/template";
    import type { JsonValue } from "../document/value";
    import { getFieldType, getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";
    import FieldSettingsForm from "./FieldSettingsForm.svelte";
    import { buildListName, getItemType } from "./item-type";
    import { findSelectedValues } from "./selected-value";
    import type { SelectedValue } from "./selected-value";
    import SettingsForm from "./SettingsForm.svelte";

    interface Props {
        /** Values and settings on screen. */
        content: Content;
        /** Template that the values belong to. Undefined for the data. */
        template?: Template;
        /** Ids of the values in the selected rows, in file order. Empty when no row is selected. */
        selectedIds: ReadonlySet<number>;
        /** Number and kind of several selected rows, such as "3 fields". Undefined for fewer than two. */
        countLabel?: string;
        /** Whether the settings can be changed. */
        isDisabled: boolean;
        /** Width in pixels. */
        width: number;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives the new style of some ID fields, by the id of a value in each. */
        onChangeIdentifierStyles: (styles: ReadonlyMap<number, IdentifierStyle>) => void;
        /** Receives the id of a value in each of some file path fields, and their new style. The paths change with it. */
        onChangePathStyle: (valueIds: readonly number[], style: PathStyle) => void;
        /** Go back to the selected row. */
        onLeave: () => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
    }

    const MIN_WIDTH_PIXELS = 220;
    const MAX_WIDTH_PIXELS = 480;

    let {
        content,
        template,
        selectedIds,
        countLabel,
        isDisabled,
        width,
        onEdit,
        onChangeIdentifierStyles,
        onChangePathStyle,
        onLeave,
        onResize,
    }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window

    // a root that is a primitive value has no row to select
    const hasRows = $derived(content.root.kind === "object" || content.root.kind === "list");
    const shownIds = $derived(hasRows ? selectedIds : new Set([content.root.id]));
    const selectedValues = $derived(findSelectedValues(content, shownIds, template));
    const first = $derived(selectedValues.at(0));

    const name = $derived(countLabel ?? first?.name ?? "");
    const names = $derived([...new Set(selectedValues.map((selected) => selected.name))]);
    const typeNames = $derived([...new Set(selectedValues.map(nameType))]);

    // one for each place, as a change to one reaches all that share it
    const settingsOwners = $derived(findFirstOfEachPlace(selectedValues));
    const ownerIds = $derived(settingsOwners.map(({ value }) => value.id));
    // undefined when one of them is an item
    const fields = $derived.by(() => {
        const found = settingsOwners.flatMap(({ field }) => field ?? []);
        return found.length === settingsOwners.length ? found : undefined;
    });
    const takesUnique = $derived(
        selectedValues.every(({ value, isItemField }) => isItemField === true && isComparable(value)),
    );
    // undefined when they differ
    const type = $derived.by(() => {
        const types = new Set(selectedValues.map(findType));
        return types.size === 1 ? [...types][0] : undefined;
    });
    const hasSettings = $derived(
        fields !== undefined || (type !== undefined && getFieldTypeLook(type).settings !== undefined),
    );
    const reachText = $derived.by(() => {
        const reaches = new Set(selectedValues.map(({ reach }) => reach));
        const known = [...reaches].filter((reach) => reach !== undefined).join(", ");
        if (known === "") {
            return "";
        }
        return reaches.size === 1 ? `Applies to ${known}` : `Some of these apply to ${known}`;
    });

    function findFirstOfEachPlace(values: readonly SelectedValue[]): readonly SelectedValue[] {
        const firstByPlace = new Map<string, SelectedValue>();
        for (const selected of values) {
            if (!firstByPlace.has(selected.settingsPlace)) {
                firstByPlace.set(selected.settingsPlace, selected);
            }
        }
        return [...firstByPlace.values()];
    }

    function nameType(selected: SelectedValue): string {
        const { value, shape } = selected;
        if (value.kind === "list") {
            return buildListName(getItemType(value, shape, content.schema.templates));
        }
        return getFieldTypeLook(findType(selected)).label;
    }

    function findType({ value, shape }: SelectedValue): FieldType {
        return isClearedNumber(value) ? "number" : getFieldType(value, shape);
    }

    // a cleared number is a null. It stays a number while its box or its settings have the focus
    function isClearedNumber({ kind, id }: JsonValue): boolean {
        const focusedId = document.activeElement?.id ?? "";
        const [firstId] = shownIds; // the boxes have the id of the first
        return kind === "null" && (focusedId === `value-${id}` || focusedId.startsWith(`settings-${firstId}-`));
    }

    function resize(newWidth: number): void {
        draggedWidth = null;
        onResize(newWidth);
    }

    function runKey(event: KeyboardEvent): void {
        if (event.key !== "Escape" || event.isComposing || shownIds.size === 0) {
            return;
        }
        event.preventDefault();
        onLeave();
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    aria-label="Side panel"
    class="relative col-start-2 row-span-2 row-start-1 max-w-full min-w-55"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
>
    <ResizeHandle
        label="Width of the side panel"
        size={shownWidth}
        minSize={MIN_WIDTH_PIXELS}
        maxSize={MAX_WIDTH_PIXELS}
        onDrag={(newWidth) => (draggedWidth = newWidth)}
        onResize={resize}
    />
    <div class="bg-background rounded-panel flex h-full flex-col overflow-hidden border">
        <h2 class="flex h-9 shrink-0 items-center px-4">Settings</h2>
        <div class="min-h-0 flex-1 overflow-auto px-4 pt-1 pb-3.5" inert={isDisabled}>
            {#if shownIds.size === 0}
                <p class="text-muted-foreground">Select a field to see its settings.</p>
            {:else if first === undefined}
                <p class="text-muted-foreground">This field is not in the file.</p>
            {:else}
                <h3 class="text-accent-foreground text-base font-semibold wrap-anywhere">{name}</h3>
                <p class="text-muted-foreground wrap-anywhere">{typeNames.join(", ")}</p>
                {#if countLabel !== undefined}
                    <p class="text-muted-foreground mt-1 line-clamp-4 text-xs wrap-anywhere">{names.join(", ")}</p>
                {/if}
                {#if content.schema.isLocked}
                    {#if countLabel === undefined && first.field?.description !== undefined}
                        <p class="mt-4 wrap-anywhere whitespace-pre-line">{first.field.description}</p>
                    {/if}
                    <p class="text-muted-foreground mt-4">The structure is locked.</p>
                {:else}
                    {#key [...shownIds].join()}
                        <div class="mt-4 grid gap-3">
                            {#if fields !== undefined}
                                <FieldSettingsForm valueIds={ownerIds} {fields} {takesUnique} {onEdit} />
                            {/if}
                            {#if type !== undefined}
                                <SettingsForm
                                    valueIds={ownerIds}
                                    {type}
                                    shapes={settingsOwners.map(({ shape }) => shape)}
                                    {onEdit}
                                    {onChangeIdentifierStyles}
                                    {onChangePathStyle}
                                />
                            {/if}
                            {#if !hasSettings}
                                <p class="text-muted-foreground">
                                    {countLabel === undefined
                                        ? "No settings for this type."
                                        : "These have no settings in common."}
                                </p>
                            {:else if reachText !== ""}
                                <p class="text-muted-foreground text-xs wrap-anywhere">{reachText}</p>
                            {/if}
                            {#if hasRows && countLabel === undefined}
                                <p class="text-muted-foreground text-xs">
                                    {SHORTCUT_KEY}+click or Shift+click rows to edit several.
                                </p>
                            {/if}
                        </div>
                    {/key}
                {/if}
            {/if}
        </div>
    </div>
</aside>
