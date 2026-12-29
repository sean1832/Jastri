<script lang="ts">
    import Input from "../controls/Input.svelte";
    import { changeFieldSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import { buildVisit } from "./visit";

    interface Props {
        /** Id of the value in the field. */
        valueId: number;
        /** Key of the field, which shows without a label. */
        fieldKey: string;
        /** Undefined for none. */
        label?: string;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    let { valueId, fieldKey, label, onEdit }: Props = $props();

    let visit = 0;
    let draft = $state.raw<string | null>(null); // typed text with its spaces, shown until the label changes elsewhere

    const shownLabel = $derived(draft !== null && toLabel(draft) === label ? draft : (label ?? ""));

    function update(typed: string): void {
        draft = typed;
        onEdit((document) => changeFieldSettings(document, valueId, { label: toLabel(typed) }), visit);
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    function toLabel(typed: string): string | undefined {
        return typed.trim() || undefined;
    }
</script>

<div class="grid gap-1">
    <label for={`label-${valueId}`}>Label</label>
    <Input
        id={`label-${valueId}`}
        value={shownLabel}
        placeholder={fieldKey}
        autocomplete="off"
        onfocus={() => (visit = buildVisit())}
        onblur={dropDraft}
        oninput={(event) => update(event.currentTarget.value)}
    />
</div>
