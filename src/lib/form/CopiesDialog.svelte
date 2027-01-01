<script lang="ts">
    import { Dialog } from "bits-ui";
    import { untrack } from "svelte";
    import Button from "../controls/Button.svelte";
    import Checkbox from "../controls/Checkbox.svelte";
    import Select from "../controls/Select.svelte";
    import {
        clearCopyField,
        fillCopyFields,
        findCopyFields,
        findDefaultValue,
        findFillableFields,
        findReplaceableCopies,
        isSameField,
        replaceCopyFields,
        resolveFieldShape,
        setCopyField,
    } from "../document/copy-fields";
    import type { CopyField, TemplateField } from "../document/copy-fields";
    import type { Edit } from "../document/edits";
    import { buildIdentifier } from "../document/identifier-text";
    import type { ClearedField } from "../document/missing-fields";
    import type { Schema } from "../document/schema";
    import { dropFieldSettings } from "../document/shape";
    import { copyBlank } from "../document/template";
    import type { Template } from "../document/template";
    import { buildId, copyValue, isPrimitive } from "../document/value";
    import type { JsonValue } from "../document/value";
    import { findCopyNames } from "./copy-names";
    import type { CopyName } from "./copy-names";
    import { buildCount } from "./entry-labels";
    import { getFieldType, isCleared } from "./field-types";
    import type { FieldType } from "./field-types";
    import { focusFirst } from "./focus";
    import type { SystemAccess } from "./system-access";
    import { buildSetMessage } from "./update-message";
    import ValueBox from "./ValueBox.svelte";

    interface Props {
        /** Root value of the file. */
        root: JsonValue;
        /** Templates and settings of the file. */
        schema: Schema;
        /** Template whose copies are listed. */
        template: Template;
        /** Field that is shown of every copy. */
        field: TemplateField;
        /** Value of the field in the template. */
        defaultValue: JsonValue;
        /** Whether it opens with only the copies that lack the field. */
        isFilteredFirst: boolean;
        /** Receives another field of the template to show. */
        onPickField: (field: TemplateField) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Take back the last edit. */
        onUndo: () => void;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
        onClose: () => void;
    }

    /** Message about the last value that went to many copies. */
    interface SetNotice {
        readonly message: string;
        /** Root value right after it. With any other root the message is out of date. */
        readonly root: JsonValue;
    }

    const ROWS_STEP = 200; // more at once makes the page slow

    let {
        root,
        schema,
        template,
        field,
        defaultValue,
        isFilteredFirst,
        onPickField,
        onEdit,
        onUndo,
        systemAccess,
        onClose,
    }: Props = $props();

    // the copies that lacked the field when the filter was set, so a row stays while it is filled in
    let filteredIds = $state.raw(untrack(() => (isFilteredFirst ? findLackingIds(field) : null)));
    // a copy without a title would take the text that is typed as its name
    let names = $state.raw(untrack(() => findNames(field)));
    let shownCount = $state(ROWS_STEP);
    let valueForAll = $state.raw<JsonValue | null>(null); // null until something is typed
    let blankForAll = $state.raw(untrack(() => copyBlank(defaultValue)));
    let setNotice = $state.raw<SetNotice | null>(null);
    let drafts = new Map<number, JsonValue>(); // by copy, so a box keeps its id while it is filled
    let clearedFields = new Map<number, ClearedField>(); // by copy

    const fields = $derived(findFillableFields(template, schema.templates));
    const fieldIndex = $derived(fields.findIndex((other) => isSameField(other, field)));
    const fieldItems = $derived(fields.map(({ keys }, index) => ({ value: String(index), label: keys.join(" > ") })));
    const fieldName = $derived(field.keys.join(" > "));
    const shape = $derived(resolveFieldShape(schema.templates, field));
    const copyFields = $derived(findCopyFields({ root, schema }, field));
    const lackingCount = $derived(copyFields.filter(({ value }) => value === undefined).length);
    const isIdentifier = $derived(getFieldType(defaultValue, shape) === "identifier");
    const isFillOnly = $derived(filteredIds !== null);
    const settableCount = $derived(isFillOnly ? lackingCount : findReplaceableCopies({ root, schema }, field).size);
    // the same value in every copy would be a problem in a unique field
    const takesOneForAll = $derived(settableCount > 0 && !isIdentifier && !shape.isUnique);
    const shownForAll = $derived(valueForAll ?? blankForAll);
    const shownNotice = $derived(setNotice?.root === root ? setNotice.message : null);
    const rows = $derived.by(() => {
        const ids = filteredIds;
        return ids === null ? copyFields : copyFields.filter(({ copyId }) => ids.has(copyId));
    });

    function findLackingIds(someField: TemplateField): ReadonlySet<number> {
        const lacking = findCopyFields({ root, schema }, someField).filter(({ value }) => value === undefined);
        return new Set(lacking.map(({ copyId }) => copyId));
    }

    function findNames(someField: TemplateField): ReadonlyMap<number, CopyName> {
        const ids = findCopyFields({ root, schema }, someField).map(({ copyId }) => copyId);
        return findCopyNames(root, new Set(ids), template);
    }

    // undo may bring back a copy that was not there on opening
    function getName(copyId: number): CopyName {
        return names.get(copyId) ?? { label: template.name, location: "" };
    }

    function pickField(index: string): void {
        const picked = fields[Number(index)];
        const pickedValue = findDefaultValue(schema.templates, picked);
        if (pickedValue === undefined) {
            return; // never, the list is made from the template
        }
        filteredIds = filteredIds === null ? null : findLackingIds(picked);
        names = findNames(picked);
        shownCount = ROWS_STEP;
        valueForAll = null;
        blankForAll = copyBlank(pickedValue);
        setNotice = null;
        drafts = new Map();
        clearedFields = new Map();
        onPickField(picked);
    }

    function setFilter(isFiltered: boolean): void {
        filteredIds = isFiltered ? findLackingIds(field) : null;
        shownCount = ROWS_STEP;
    }

    function setForAll(newValue: JsonValue): void {
        const isBlank = newValue.kind === "null" || (newValue.kind === "text" && newValue.text === "");
        valueForAll = isBlank ? null : newValue;
    }

    function applyAll(event: SubmitEvent): void {
        event.preventDefault();
        const value = valueForAll;
        if (value === null) {
            return;
        }
        const setFields = isFillOnly ? fillCopyFields : replaceCopyFields;
        const message = buildSetMessage(settableCount, isFillOnly ? 0 : settableCount - lackingCount);
        onEdit((document) => setFields(document, field, () => copyValue(value)));
        valueForAll = null;
        setNotice = { message, root };
        void focusFirst("copies-all", "copies-close"); // without any copy left to fill in, the box is gone
    }

    function undoSet(): void {
        onUndo();
        void focusFirst("copies-all", "copies-close"); // the button is gone
    }

    // one ID for all would not tell them apart
    function fillAllIdentifiers(): void {
        const message = buildSetMessage(lackingCount, 0);
        onEdit((document) => {
            return fillCopyFields(document, field, () => ({
                kind: "text",
                id: buildId(),
                text: buildIdentifier(shape),
            }));
        });
        setNotice = { message, root };
        void focusFirst("copies-close"); // the button is gone
    }

    function changeCopy(copyId: number, value: JsonValue, newValue: JsonValue, visit?: number): void {
        onEdit((document) => {
            const clearing = isCleared(newValue, findType(value)) ? clearCopyField(document, copyId, field) : null;
            if (clearing === null) {
                return setCopyField(document, copyId, field, newValue, clearedFields.get(copyId));
            }
            clearedFields.set(copyId, clearing.clearedField);
            return clearing.document;
        }, visit);
    }

    function getDraft(copyId: number): JsonValue {
        const draft = drafts.get(copyId) ?? copyBlank(defaultValue);
        drafts.set(copyId, draft);
        return draft;
    }

    // a cleared number is a null
    function findType(value: JsonValue): FieldType {
        return value.kind === "null" && defaultValue.kind === "number" ? "number" : getFieldType(value, shape);
    }

    function keepForTitleBar(event: PointerEvent): void {
        const isOnOverlay = event.target instanceof Element && event.target.matches("[data-dialog-overlay]");
        if (!isOnOverlay) {
            event.preventDefault(); // moving the window must not close the list
        }
    }
</script>

<Dialog.Root open onOpenChange={(isStillOpen) => !isStillOpen && onClose()}>
    <Dialog.Portal>
        <!-- below the pickers and menus of the boxes, which hang from the page -->
        <Dialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-20 bg-black/30" />
        <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={keepForTitleBar}
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-20 flex max-h-[min(640px,calc(100vh-96px))] w-160 max-w-[calc(100vw-32px)] -translate-1/2 flex-col gap-3 rounded-lg border p-5 shadow-lg outline-none"
        >
            <Dialog.Title class="text-base font-semibold wrap-anywhere">Edit in every {template.name}</Dialog.Title>
            <div class="flex items-center justify-between gap-3">
                <Select
                    label="Field"
                    text={fieldName}
                    value={String(fieldIndex)}
                    groups={[fieldItems]}
                    class="border-input bg-box border font-semibold"
                    onSelect={pickField}
                />
                <label class="flex items-center gap-2">
                    <Checkbox
                        id="copies-filter"
                        checked={filteredIds !== null}
                        onchange={(event) => setFilter(event.currentTarget.checked)}
                    />
                    Only not set
                </label>
            </div>
            {#if lackingCount > 0 && isIdentifier}
                <div class="flex items-center justify-between gap-2.5 border-y py-3">
                    <span>{lackingCount} not set</span>
                    <Button variant="primary" class="h-7" onclick={fillAllIdentifiers}>Generate IDs</Button>
                </div>
            {:else if takesOneForAll && isPrimitive(shownForAll)}
                <form class="grid grid-cols-[200px_minmax(0,1fr)_auto] gap-2.5 border-y py-3" onsubmit={applyAll}>
                    <label for="copies-all" class="flex min-h-7 items-center self-start"> New value </label>
                    <ValueBox
                        id="copies-all"
                        label={`New value of ${fieldName}`}
                        subject={fieldName}
                        value={shownForAll}
                        isMissing={valueForAll === null}
                        type={findType(shownForAll)}
                        shape={dropFieldSettings(shape)}
                        onChange={setForAll}
                        {systemAccess}
                    />
                    <Button type="submit" variant="primary" class="h-7" disabled={valueForAll === null}>
                        Apply all
                    </Button>
                </form>
            {/if}
            <!-- room at the end for the message of the last box -->
            <ul
                class="-mx-2 min-h-0 flex-1 overflow-auto px-2 pb-8"
                aria-label={`${fieldName} in every ${template.name}`}
            >
                {#each rows.slice(0, shownCount) as { copyId, value } (copyId)}
                    <li class="grid grid-cols-[200px_minmax(0,1fr)] gap-2.5 py-1">
                        <label for={`copy-${copyId}`} class="flex min-h-7 min-w-0 items-center gap-2 self-start">
                            <span class="truncate font-semibold">{getName(copyId).label}</span>
                            <span
                                class="text-muted-foreground min-w-6 flex-1 truncate"
                                data-tooltip={getName(copyId).location}
                            >
                                {getName(copyId).location}
                            </span>
                        </label>
                        {@render box(copyId, value ?? getDraft(copyId), value === undefined)}
                    </li>
                {:else}
                    <li class="text-muted-foreground py-1">Every {template.name} has it.</li>
                {/each}
                {#if rows.length > shownCount}
                    <li>
                        <button
                            type="button"
                            class="text-link hover:bg-accent h-8 w-full cursor-pointer rounded-sm text-left"
                            onclick={() => (shownCount += ROWS_STEP)}
                        >
                            Show more ({rows.length - shownCount} left)
                        </button>
                    </li>
                {/if}
            </ul>
            <div class="flex min-h-7 items-center gap-3">
                <!-- always on the page, or a screen reader would not read the message -->
                <span role="status" class="text-muted-foreground">{shownNotice}</span>
                {#if shownNotice !== null}
                    <Button onclick={undoSet}>Undo</Button>
                {/if}
                <Button id="copies-close" class="ml-auto" onclick={onClose}>Close</Button>
            </div>
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>

{#snippet box(copyId: number, value: JsonValue, isMissing: boolean)}
    {#if isPrimitive(value)}
        <ValueBox
            id={`copy-${copyId}`}
            label={`${fieldName} of ${getName(copyId).label}`}
            subject={fieldName}
            {value}
            {isMissing}
            type={findType(value)}
            {shape}
            isLocked={schema.isLocked}
            isRemembered={value.kind === defaultValue.kind}
            onChange={(newValue, visit) => changeCopy(copyId, value, newValue, visit)}
            {systemAccess}
        />
    {:else}
        <span class="text-muted-foreground flex min-h-7 items-center px-1.75">{buildCount(value)}</span>
    {/if}
{/snippet}
