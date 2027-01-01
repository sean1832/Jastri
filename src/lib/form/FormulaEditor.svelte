<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import { onMount } from "svelte";
    import { showText } from "../code-editor/code-editor";
    import type { FormulaDetails } from "../document/results";
    import { layOutFormula, writeOnOneLine } from "../formula/layout";
    import { fillInNumbers } from "../formula/tokens";
    import { buildFormulaEditor, showMistake } from "./formula-editor";

    interface Props {
        id: string;
        /** Name for screen readers. */
        label: string;
        /** Formula of the field, on one line. Undefined for none. */
        formula?: string;
        /** Fields that the formula can name, and its result. */
        details: FormulaDetails;
        /** Receives the formula on one line, undefined for a blank one, and whether it starts a new undo step. */
        onInput: (formula: string | undefined, isNewStep: boolean) => void;
    }

    const LINE_LENGTH_MIN = 16; // characters, or a narrow panel breaks each line at every sign

    let { id, label, formula, details, onInput }: Props = $props();

    let host: HTMLElement;
    let editor = $state.raw<EditorView>();
    let lineLength = $state(LINE_LENGTH_MIN);
    let draft = $state.raw<string | null>(null); // with the lines of the user, until the formula changes elsewhere

    const shownText = $derived.by(() => {
        const isCurrent = draft !== null && toFormula(draft) === formula;
        return isCurrent && draft !== null ? draft : layOutFormula(formula ?? "", lineLength);
    });
    const mistake = $derived(details.result?.kind === "mistake" ? details.result : null);
    const calculation = $derived.by(() => {
        if (formula === undefined || details.result?.kind !== "number") {
            return null;
        }
        const numbers = new Map(details.fields.map(({ key, number }) => [key, number ?? undefined]));
        return `${fillInNumbers(writeOnOneLine(formula), (key) => numbers.get(key))} = ${details.result.number}`;
    });

    onMount(() => {
        editor = buildFormulaEditor(host, shownText, {
            label,
            readFields: () => details.fields,
            onInput: update,
            onResize: (length) => (lineLength = Math.max(length, LINE_LENGTH_MIN)),
        });
        return () => editor?.destroy();
    });

    $effect(() => {
        if (editor !== undefined) {
            showText(editor, shownText);
        }
    });

    $effect(() => {
        if (editor !== undefined) {
            showMistake(editor, mistake?.span ?? null);
        }
    });

    function update(text: string, isNewStep: boolean): void {
        draft = text;
        onInput(toFormula(text), isNewStep);
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    function toFormula(text: string): string | undefined {
        return writeOnOneLine(text) || undefined;
    }
</script>

<div
    {id}
    bind:this={host}
    class={[
        "bg-box min-w-0 cursor-text rounded-sm border",
        "focus-within:outline-ring focus-within:outline focus-within:-outline-offset-1",
        mistake === null ? "border-input" : "border-destructive",
    ]}
    onfocusout={dropDraft}
></div>
{#if mistake !== null}
    <p role="status" class="text-destructive text-xs wrap-anywhere">{mistake.message}</p>
{:else if calculation !== null}
    <p class="text-muted-foreground line-clamp-4 font-mono text-xs wrap-anywhere">{calculation}</p>
{/if}
