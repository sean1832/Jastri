<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
    import Input from "../controls/Input.svelte";
    import Textarea from "../controls/Textarea.svelte";
    import { changeFieldSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { SelectedField } from "./selected-value";
    import { buildVisit } from "./visit";

    interface Props {
        /** Id of the value in the field. */
        valueId: number;
        field: SelectedField;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    type TextSetting = "label" | "description";

    /** Typed text with the spaces around it, shown until the setting changes elsewhere or the box is left. */
    interface Draft {
        readonly name: TextSetting;
        readonly typed: string;
    }

    let { valueId, field, onEdit }: Props = $props();

    let visit = 0;
    let draft = $state.raw<Draft | null>(null);

    function getShownText(name: TextSetting): string {
        if (draft?.name === name && toSetting(draft.typed) === field[name]) {
            return draft.typed;
        }
        return field[name] ?? "";
    }

    function update(name: TextSetting, typed: string): void {
        draft = { name, typed };
        onEdit((document) => changeFieldSettings(document, valueId, { [name]: toSetting(typed) }), visit);
    }

    function setRequired(isRequired: boolean): void {
        onEdit((document) => changeFieldSettings(document, valueId, { isRequired: isRequired || undefined }));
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
        <label for={`label-${valueId}`}>Label</label>
        <Input
            id={`label-${valueId}`}
            value={getShownText("label")}
            placeholder={field.key}
            autocomplete="off"
            onblur={dropDraft}
            oninput={(event) => update("label", event.currentTarget.value)}
        />
    </div>
    <div class="grid gap-1">
        <label for={`description-${valueId}`}>Description</label>
        <Textarea
            id={`description-${valueId}`}
            class="max-h-60 min-h-14"
            value={getShownText("description")}
            placeholder="None"
            onblur={dropDraft}
            oninput={(event) => update("description", event.currentTarget.value)}
        />
    </div>
    <label class="flex items-center gap-2">
        <Checkbox
            id={`required-${valueId}`}
            checked={field.isRequired === true}
            onchange={(event) => setRequired(event.currentTarget.checked)}
        />
        Required
    </label>
</div>
