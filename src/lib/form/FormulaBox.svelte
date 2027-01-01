<script lang="ts">
    import Textarea from "../controls/Textarea.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";

    interface Props {
        id: string;
        /** Formula of the field. Undefined for none. */
        formula?: string;
        /** What is wrong with the formula. Null when nothing is. */
        problem: string | null;
        /** Receives the formula on one line, undefined for a blank one. */
        onInput: (formula: string | undefined) => void;
    }

    let { id, formula, problem, onInput }: Props = $props();

    let draft = $state.raw<string | null>(null); // with its spaces and line breaks, until the formula changes elsewhere

    const shownText = $derived(draft !== null && toFormula(draft) === formula ? draft : (formula ?? ""));

    function update(typed: string): void {
        draft = typed;
        onInput(toFormula(typed));
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    function toFormula(typed: string): string | undefined {
        return typed.trim().replace(/\s*[\r\n]\s*/g, " ") || undefined;
    }
</script>

<ValidationMessage id={`${id}-message`} text={problem}>
    <Textarea
        {id}
        class="min-h-7 font-mono"
        rows={1}
        value={shownText}
        placeholder="None"
        autocomplete="off"
        spellcheck="false"
        aria-invalid={problem !== null}
        aria-describedby={problem === null ? undefined : `${id}-message`}
        oninput={(event) => update(event.currentTarget.value)}
        onblur={dropDraft}
    />
</ValidationMessage>
