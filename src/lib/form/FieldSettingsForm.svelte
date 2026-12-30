<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
    import Textarea from "../controls/Textarea.svelte";
    import { changeFieldSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { FieldSettings } from "../document/shape";
    import { buildVisit } from "./visit";

    interface Props {
        /** Id of the value in the field. */
        valueId: number;
        field: FieldSettings;
        /** Whether the items of a list can be told to differ in the field. */
        takesUnique: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    let { valueId, field, takesUnique, onEdit }: Props = $props();

    let visit = 0;
    let draft = $state.raw<string | null>(null); // with the spaces around it, until the text changes elsewhere

    const shownDescription = $derived(
        draft !== null && toSetting(draft) === field.description ? draft : (field.description ?? ""),
    );

    function setDescription(typed: string): void {
        draft = typed;
        onEdit((document) => changeFieldSettings(document, valueId, { description: toSetting(typed) }), visit);
    }

    function setRequired(isRequired: boolean): void {
        onEdit((document) => changeFieldSettings(document, valueId, { isRequired: isRequired || undefined }));
    }

    function setUnique(isUnique: boolean): void {
        onEdit((document) => changeFieldSettings(document, valueId, { isUnique: isUnique || undefined }));
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    function toSetting(typed: string): string | undefined {
        return typed.trim() || undefined;
    }
</script>

<div role="presentation" class="grid gap-3" onfocusin={() => (visit = buildVisit())}>
    <div class="grid gap-1">
        <label for={`description-${valueId}`}>Description</label>
        <Textarea
            id={`description-${valueId}`}
            class="max-h-60 min-h-14"
            value={shownDescription}
            placeholder="None"
            onblur={dropDraft}
            oninput={(event) => setDescription(event.currentTarget.value)}
        />
    </div>
    <div class="flex flex-wrap gap-x-5 gap-y-3">
        <label class="flex items-center gap-2">
            <Checkbox
                id={`required-${valueId}`}
                checked={field.isRequired === true}
                onchange={(event) => setRequired(event.currentTarget.checked)}
            />
            Required
        </label>
        {#if takesUnique}
            <label class="flex items-center gap-2">
                <Checkbox
                    id={`unique-${valueId}`}
                    checked={field.isUnique === true}
                    onchange={(event) => setUnique(event.currentTarget.checked)}
                />
                Unique
            </label>
        {/if}
    </div>
</div>
