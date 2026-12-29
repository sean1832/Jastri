<script lang="ts">
    import type { SvelteSet } from "svelte/reactivity";
    import { tick } from "svelte";
    import Menu from "../controls/Menu.svelte";
    import QuestionDialog from "../controls/QuestionDialog.svelte";
    import type { Question } from "../controls/QuestionDialog.svelte";
    import { retypeValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Schema } from "../document/schema";
    import type { Shape } from "../document/shape";
    import type { JsonValue } from "../document/value";
    import { buildSummary } from "./entry-labels";
    import EntryRows from "./EntryRows.svelte";
    import { buildFirstValue, convertValue, getFieldType, getFieldTypeLook, setFieldType } from "./field-types";
    import type { FieldType } from "./field-types";
    import { findRowCommand } from "./row-shortcuts";
    import SettingsForm from "./SettingsForm.svelte";
    import { buildTypeItems } from "./type-items";
    import TypeButton from "./TypeButton.svelte";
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

    const ROW_KEYS = ["Enter", " ", "ArrowLeft", "ArrowRight", "Delete"];

    let { root, schema, openIds, selectedId, onSelect, onEdit }: Props = $props();

    const { rootShape, templates } = $derived(schema);

    let form: HTMLElement;
    let question = $state.raw<Question | null>(null);
    // for a root that is a primitive value
    let typeMenuAnchor = $state.raw<HTMLElement | null>(null);
    let settingsAnchor = $state.raw<HTMLElement | null>(null);

    // asks first when the change loses data
    function convert(value: JsonValue, shape: Shape, type: FieldType, onOpenSettings: () => void): void {
        const newValue = convertValue(value, type);
        if (newValue !== null) {
            void replace(value, newValue, type, onOpenSettings);
            return;
        }
        const isContainer = value.kind === "group" || value.kind === "list";
        const loss = isContainer ? `everything in it (${buildSummary(value, false)})` : "its current value";
        question = {
            title: `Change ${getFieldTypeLook(getFieldType(value, shape)).label} to ${getFieldTypeLook(type).label}?`,
            text: `This removes ${loss}.`,
            choices: [{ label: "Change", answer: "change", variant: "destructive" }],
            onAnswer: (answer) => {
                question = null;
                if (answer === null) {
                    void focusFirst(`row-${value.id}`, `value-${value.id}`);
                    return;
                }
                void replace(value, buildFirstValue(type), type, onOpenSettings);
            },
        };
    }

    async function replace(
        value: JsonValue,
        newValue: JsonValue,
        type: FieldType,
        onOpenSettings: () => void,
    ): Promise<void> {
        const { id } = value;
        if (newValue.kind === "group" || newValue.kind === "list") {
            openIds.add(id);
        }
        onEdit((document) => {
            const retyped = newValue === value ? document : retypeValue(document, id, newValue);
            return setFieldType(retyped, id, type);
        });
        // a null has no box, a root has no heading and no row
        await focusFirst(`value-${id}`, `heading-${id}`, `row-${id}`, `add-${id}`, `type-${id}`);
        if (type === "choice") {
            onOpenSettings(); // for its options
        }
    }

    // first element on screen among the ids, with its text selected as Tab does
    async function focusFirst(...ids: string[]): Promise<void> {
        await tick();
        const elements = ids.map((id) => document.getElementById(id));
        const element = elements.find((candidate) => candidate !== null);
        element?.focus();
        if (element instanceof HTMLInputElement) {
            element.select();
        }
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
                {templates}
                {openIds}
                {selectedId}
                {onSelect}
                onConvert={convert}
                {onEdit}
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
                buildTypeItems(root, rootShape, false, (type) => convert(root, rootShape, type, openRootSettings)),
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
