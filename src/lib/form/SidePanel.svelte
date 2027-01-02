<script lang="ts">
    import { onDestroy, tick } from "svelte";
    import ResizeHandle from "../controls/ResizeHandle.svelte";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import { findRepeatedIds, isComparable } from "../document/checks";
    import { replaceValue, replaceValues } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { PathStyle } from "../document/file-path-text";
    import type { IdentifierStyle } from "../document/identifier-text";
    import { findNamedField, renameNamedField } from "../document/named-field";
    import type { NamedField } from "../document/named-field";
    import { dropFieldSettings } from "../document/shape";
    import type { Content } from "../document/shape-home";
    import type { Template } from "../document/template";
    import { isPrimitive } from "../document/value";
    import type { JsonValue, PrimitiveValue } from "../document/value";
    import { getFieldType, getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";
    import FieldSettingsForm from "./FieldSettingsForm.svelte";
    import { focusFirst } from "./focus";
    import { buildListName, getItemType } from "./item-type";
    import NameBox from "./NameBox.svelte";
    import { isRememberedField } from "./remembered-field";
    import { findSelectedValues } from "./selected-value";
    import type { SelectedValue } from "./selected-value";
    import SettingsForm from "./SettingsForm.svelte";
    import { findSharedSettings } from "./shared-settings";
    import { findSharedValue } from "./shared-value";
    import type { SharedValue } from "./shared-value";
    import type { SystemAccess } from "./system-access";
    import ValueBox from "./ValueBox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Values and settings on screen. */
        content: Content;
        /** Template that the values belong to. Undefined for the data. */
        template?: Template;
        /** Ids of the values in the selected rows, in file order. Empty when no row is selected. */
        selectedIds: ReadonlySet<number>;
        /** Number and kind of several selected rows, such as "3 fields". Undefined for fewer than two. */
        countLabel?: string;
        /** Whether nothing can be changed, as while the JSON holds a draft. */
        isDisabled: boolean;
        /** Messages of the values that another item of their list has too, by the id of the value. */
        repeatMessages: ReadonlyMap<number, string>;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
        /** Width in pixels. */
        width: number;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** The user left the panel after changing values. Receives their ids, and the visit that changed them. */
        onLeaveValues: (valueIds: readonly number[], visit: number | undefined) => void;
        /** The user left the name of a field. Receives the id of its value. */
        onLeaveName: (valueId: number) => void;
        /** Receives the new style of some ID fields, by the id of a value in each. */
        onChangeIdentifierStyles: (styles: ReadonlyMap<number, IdentifierStyle>) => void;
        /** Receives the id of a value in each of some file path fields, and their new style. The paths change with it. */
        onChangePathStyle: (valueIds: readonly number[], style: PathStyle) => void;
        /** Go back to the selected row. */
        onLeave: () => void;
        /** Receives the new width in pixels. */
        onResize: (width: number) => void;
    }

    /** Values that were changed in the panel. */
    interface ValueChange {
        readonly valueIds: readonly number[];
        readonly visit?: number;
    }

    /** Values of several rows, as they were when a visit to their box started. */
    interface ReplacedValues {
        readonly visit?: number;
        readonly values: readonly PrimitiveValue[];
    }

    const MIN_WIDTH_PIXELS = 220;
    const MAX_WIDTH_PIXELS = 480;

    let {
        content,
        template,
        selectedIds,
        countLabel,
        isDisabled,
        repeatMessages,
        systemAccess,
        width,
        onEdit,
        onLeaveValues,
        onLeaveName,
        onChangeIdentifierStyles,
        onChangePathStyle,
        onLeave,
        onResize,
    }: Props = $props();

    let draggedWidth = $state<number | null>(null);
    let shownWidth = $state(0); // less than asked for in a narrow window
    let lastChange: ValueChange | null = null;
    let replaced: ReplacedValues | null = null;

    // a root that is a primitive value has no row to select
    const hasRows = $derived(content.root.kind === "object" || content.root.kind === "list");
    const shownIds = $derived(hasRows ? selectedIds : new Set([content.root.id]));
    const selectedValues = $derived(findSelectedValues(content, shownIds, template));
    const first = $derived(selectedValues.at(0));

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
    // undefined when there is no formula to set
    const formulaDetails = $derived.by(() => {
        const details = settingsOwners.length === 1 ? first?.findFormulaDetails?.() : undefined;
        const isShared = selectedValues.length > 1; // each item has a result of its own
        const hasResult = details?.result !== undefined && details.result.kind !== "mistakes";
        return isShared && hasResult ? { ...details, result: undefined } : details;
    });
    // field that alone has the formula, so that the formula can change its value once
    const formulaField = $derived.by(() => {
        const isAlone = selectedValues.length === 1 && first?.reach === undefined;
        return isAlone && first?.placedField !== undefined ? first.placedField.field : undefined;
    });
    // undefined when they differ
    const type = $derived.by(() => {
        const types = new Set(selectedValues.map(findType));
        return types.size === 1 ? [...types][0] : undefined;
    });
    const sharedValue = $derived(selectedValues.length > 1 ? findSharedValue(selectedValues, type) : undefined);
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

    onDestroy(settleValue); // the panel can close while its box is in use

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
        const isNumber = shape.formula === undefined && isClearedNumber(value); // a formula tells the type itself
        return isNumber ? "number" : getFieldType(value, shape);
    }

    // a cleared number is a null. It stays a number while its box or its settings have the focus
    function isClearedNumber({ kind, id }: JsonValue): boolean {
        const focusedId = document.activeElement?.id ?? "";
        const [firstId] = shownIds; // the boxes have the id of the first
        return kind === "null" && (focusedId === `value-${id}` || focusedId.startsWith(`settings-${firstId}-`));
    }

    function changeValue(newValue: JsonValue, visit?: number): void {
        lastChange = { valueIds: [newValue.id], visit };
        onEdit((document) => replaceValue(document, newValue.id, newValue), visit);
    }

    function changeValues(newValue: JsonValue, visit?: number): void {
        if (!isPrimitive(newValue)) {
            return; // never, a box gives none
        }
        const isBlank = newValue.kind === "null" || (newValue.kind === "text" && newValue.text === "");
        const fieldValues = selectedValues.filter(({ placedField }) => placedField !== undefined);
        lastChange = { valueIds: isBlank ? fieldValues.map(({ value }) => value.id) : [], visit }; // an item stays
        if (replaced === null || visit === undefined || replaced.visit !== visit) {
            replaced = { visit, values: selectedValues.map(({ value }) => value).filter(isPrimitive) };
        }
        const newValues = new Map([...shownIds].map((id) => [id, newValue]));
        onEdit((document) => replaceValues(document, newValues), visit);
    }

    // `12` on the way to `12 * 2` has replaced them
    function restoreValues(visit: number): void {
        if (replaced?.visit === visit) {
            const oldValues = new Map(replaced.values.map((value) => [value.id, value]));
            lastChange = null;
            onEdit((document) => replaceValues(document, oldValues), visit);
        }
    }

    async function renameEverywhere(field: NamedField, newKey: string): Promise<void> {
        const isPage = template !== undefined;
        onEdit((document) => renameNamedField(document, field, newKey, isPage), buildVisit());
        await tick();
        const [valueId] = field.valueIds;
        onLeaveName(valueId); // on the page of a template, it asks about the copies
    }

    function settleValue(): void {
        const change = lastChange;
        lastChange = null;
        if (change !== null) {
            onLeaveValues(change.valueIds, change.visit);
        }
    }

    function leave(event: FocusEvent & { currentTarget: HTMLElement }): void {
        const isInside = event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
        const isWindowLeft = document.activeElement === event.target;
        if (!isInside && !isWindowLeft) {
            queueMicrotask(settleValue); // the box may be on its way out of the page, which is no time for an edit
        }
    }

    function resize(newWidth: number): void {
        draggedWidth = null;
        onResize(newWidth);
    }

    function runKey(event: KeyboardEvent): void {
        const isHandled = event.defaultPrevented || event.isComposing; // such as by the list of a formula
        if (event.key !== "Escape" || isHandled || shownIds.size === 0) {
            return;
        }
        event.preventDefault();
        onLeave();
    }
</script>

{#snippet title(selected: SelectedValue)}
    {const { value, placedField } = $derived(selected)}
    {#if placedField === undefined || content.schema.isLocked}
        <h3 class="text-accent-foreground text-base font-semibold wrap-anywhere">{selected.name}</h3>
    {:else}
        <!-- the border and padding of the box stay left of the text below it -->
        <h3 class="-mx-2">
            <NameBox
                id={`settings-${value.id}-name`}
                class="text-base"
                field={placedField.field}
                object={placedField.object}
                isRepeated={findRepeatedIds(placedField.object).has(value.id)}
                isRequired={false}
                searchQuery={null}
                {onEdit}
                onDone={() => void focusFirst(`settings-${value.id}-value`, `description-${value.id}`)}
                onCancel={onLeave}
                onLeave={() => onLeaveName(value.id)}
            />
        </h3>
    {/if}
{/snippet}

{#snippet valueSetting(selected: SelectedValue)}
    {const { value, shape } = $derived(selected)}
    {const valueType = $derived(findType(selected))}
    {#if isPrimitive(value) && valueType !== "null"}
        <div class="mt-3 grid gap-1">
            <label for={`settings-${value.id}-value`}>Value</label>
            <ValueBox
                id={`settings-${value.id}-value`}
                label={selected.name}
                {value}
                isDefault={template !== undefined}
                type={valueType}
                shape={template === undefined ? shape : dropFieldSettings(shape)}
                formula={selected.placedField === undefined ? undefined : shape.formula}
                findOtherValue={selected.findOtherValue}
                resultProblem={selected.resultProblem}
                repeatMessage={repeatMessages.get(value.id)}
                isLocked={content.schema.isLocked}
                isRemembered={isRememberedField(content, value.id, template?.key)}
                isRaw
                onChange={changeValue}
                onOpenSettings={content.schema.isLocked
                    ? undefined
                    : () => void focusFirst(`settings-${value.id}-options`)}
                {systemAccess}
            />
        </div>
    {/if}
{/snippet}

{#snippet sharedValueSetting({ value, isMixed }: SharedValue, sharedType: FieldType)}
    <div class="mt-3 grid gap-1">
        <label for={`settings-${value.id}-value`}>Value</label>
        <ValueBox
            id={`settings-${value.id}-value`}
            label={`Value of ${countLabel}`}
            subject="Value"
            {value}
            {isMixed}
            type={sharedType}
            shape={dropFieldSettings(findSharedSettings(selectedValues.map(({ shape }) => shape)).shape)}
            isLocked={content.schema.isLocked}
            isRaw
            onChange={changeValues}
            onRestore={restoreValues}
            onOpenSettings={content.schema.isLocked ? undefined : () => void focusFirst(`settings-${value.id}-options`)}
            {systemAccess}
        />
    </div>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
    aria-label="Side panel"
    class="relative col-start-2 row-span-2 row-start-1 max-w-full min-w-55"
    style:width={`${draggedWidth ?? width}px`}
    bind:offsetWidth={shownWidth}
    onkeydown={runKey}
    onfocusout={leave}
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
                {#key [...shownIds].join()}
                    {#if countLabel === undefined}
                        {@render title(first)}
                    {:else}
                        <h3 class="text-accent-foreground text-base font-semibold">{countLabel}</h3>
                    {/if}
                    <p class="text-muted-foreground wrap-anywhere">{typeNames.join(", ")}</p>
                    {#if countLabel === undefined}
                        {@render valueSetting(first)}
                    {:else}
                        <p class="text-muted-foreground mt-1 line-clamp-4 text-xs wrap-anywhere">{names.join(", ")}</p>
                        {#if sharedValue !== undefined && type !== undefined}
                            {@render sharedValueSetting(sharedValue, type)}
                        {/if}
                    {/if}
                {/key}
                <!-- what is above belongs to this row only, what is below can apply to others too -->
                <hr class="mt-4" />
                {#if content.schema.isLocked}
                    {#if countLabel === undefined && first.field?.description !== undefined}
                        <p class="mt-4 wrap-anywhere whitespace-pre-line">{first.field.description}</p>
                    {/if}
                    <p class="text-muted-foreground mt-4">The structure is locked.</p>
                {:else}
                    {#key [...shownIds].join()}
                        <div class="mt-3.5 grid gap-3">
                            {#if hasSettings && reachText !== ""}
                                <p class="text-muted-foreground text-xs wrap-anywhere">{reachText}</p>
                            {/if}
                            {#if fields !== undefined}
                                <FieldSettingsForm valueIds={ownerIds} {fields} {takesUnique} {onEdit} />
                            {/if}
                            {#if type !== undefined}
                                <SettingsForm
                                    valueIds={ownerIds}
                                    {type}
                                    shapes={settingsOwners.map(({ shape }) => shape)}
                                    {formulaDetails}
                                    {formulaField}
                                    findNamedField={(path) => findNamedField(content, ownerIds[0], path)}
                                    onRename={(field, newKey) => void renameEverywhere(field, newKey)}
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
