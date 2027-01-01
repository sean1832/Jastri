<script lang="ts">
    import Textarea from "../controls/Textarea.svelte";
    import { changeFieldSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { FieldSettings } from "../document/shape";
    import { MIXED_TEXT, findSharedSettings } from "./shared-settings";
    import SettingCheckbox from "./SettingCheckbox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Ids of the values in the fields, at least one. A change goes to all of the fields. */
        valueIds: readonly number[];
        /** Settings of each field, in the same order. */
        fields: readonly FieldSettings[];
        /** Whether the items of a list can be told to differ in the fields. */
        takesUnique: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    let { valueIds, fields, takesUnique, onEdit }: Props = $props();

    let visit = 0;
    let draft = $state.raw<string | null>(null); // with the spaces around it, until the text changes elsewhere

    const [firstId] = $derived(valueIds);
    const { shape: field, mixedNames } = $derived(findSharedSettings(fields));
    const shownDescription = $derived(
        draft !== null && toSetting(draft) === field.description ? draft : (field.description ?? ""),
    );

    function change(settings: FieldSettings, editVisit?: number): void {
        onEdit((document) => {
            return valueIds.reduce((current, id) => changeFieldSettings(current, id, settings), document);
        }, editVisit);
    }

    function setDescription(typed: string): void {
        draft = typed;
        change({ description: toSetting(typed) }, visit);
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
        <label for={`description-${firstId}`}>Description</label>
        <Textarea
            id={`description-${firstId}`}
            class="max-h-60 min-h-14"
            value={shownDescription}
            placeholder={mixedNames.has("description") ? MIXED_TEXT : "None"}
            onblur={dropDraft}
            oninput={(event) => setDescription(event.currentTarget.value)}
        />
    </div>
    <div class="flex flex-wrap gap-x-5 gap-y-3">
        <SettingCheckbox
            id={`required-${firstId}`}
            label="Required"
            isChecked={field.isRequired === true}
            isMixed={mixedNames.has("isRequired")}
            onChange={(isRequired) => change({ isRequired: isRequired || undefined })}
        />
        {#if takesUnique}
            <SettingCheckbox
                id={`unique-${firstId}`}
                label="Unique"
                isChecked={field.isUnique === true}
                isMixed={mixedNames.has("isUnique")}
                onChange={(isUnique) => change({ isUnique: isUnique || undefined })}
            />
        {/if}
    </div>
</div>
