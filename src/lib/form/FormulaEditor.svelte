<script lang="ts">
    import type { EditorView } from "@codemirror/view";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
    import { onMount } from "svelte";
    import { showText } from "../code-editor/code-editor";
    import type { FormulaDetails } from "../document/results";
    import { layOutFormula, writeOnOneLine } from "../formula/layout";
    import { fillInNumbers } from "../formula/tokens";
    import { buildFormulaEditor, showMistakes } from "./formula-editor";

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
    let isListOpen = $state(false); // of the problems
    let draft = $state.raw<string | null>(null); // with the lines of the user, until the formula changes elsewhere

    const shownText = $derived.by(() => {
        const isCurrent = draft !== null && toFormula(draft) === formula;
        return isCurrent && draft !== null ? draft : layOutFormula(formula ?? "", lineLength);
    });
    const mistakes = $derived(details.result?.kind === "mistakes" ? details.result.mistakes : []);
    const messages = $derived([...new Set(mistakes.map(({ message }) => message))]); // a wrong name can be there twice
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
            showMistakes(editor, mistakes);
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
        mistakes.length === 0 ? "border-input" : "border-destructive",
    ]}
    onfocusout={dropDraft}
></div>
{#if messages.length > 0}
    <div class="grid gap-1 text-xs">
        <div role="status">
            <button
                type="button"
                class="hover:bg-accent -ml-1 flex h-6 cursor-pointer items-center gap-1 rounded-sm px-1"
                aria-expanded={isListOpen}
                aria-controls={`${id}-problems`}
                onclick={() => (isListOpen = !isListOpen)}
            >
                <ChevronRightIcon
                    class="text-muted-foreground size-3.5 shrink-0 data-[open=true]:rotate-90"
                    data-open={isListOpen}
                />
                <TriangleAlertIcon class="text-warning size-3.5 shrink-0" />
                {messages.length}
                {messages.length === 1 ? "problem" : "problems"}
            </button>
        </div>
        <ul
            id={`${id}-problems`}
            class="text-destructive flex max-h-40 flex-col gap-1 overflow-auto wrap-anywhere"
            hidden={!isListOpen}
        >
            {#each messages as message (message)}
                <li>{message}</li>
            {/each}
        </ul>
    </div>
{:else if calculation !== null}
    <p class="text-muted-foreground line-clamp-4 font-mono text-xs wrap-anywhere">{calculation}</p>
{/if}
