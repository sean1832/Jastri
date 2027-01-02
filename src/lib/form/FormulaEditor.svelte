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
        /**
         * Receives the number that a formula with its own field in it gives once. Undefined when the formula is for
         * several fields.
         */
        onSetOnce?: (number: number) => void;
    }

    const LINE_LENGTH_MIN = 16; // characters, or a narrow panel breaks each line at every operator

    let { id, label, formula, details, onInput, onSetOnce }: Props = $props();

    let host: HTMLElement;
    let editor = $state.raw<EditorView>();
    let lineLength = $state(LINE_LENGTH_MIN);
    let isListOpen = $state(false); // of the problems
    let isVisited = $state(false);
    let draft = $state.raw<string | null>(null); // with the lines of the user, until the formula changes elsewhere

    const shownText = $derived.by(() => {
        const isCurrent = draft !== null && toFormula(draft) === formula;
        return isCurrent && draft !== null ? draft : layOutFormula(formula ?? "", lineLength);
    });
    const numberOnce = $derived(details.resultOnce?.kind === "number" ? details.resultOnce.number : undefined);
    const canSetOnce = $derived(numberOnce !== undefined && onSetOnce !== undefined);
    // a formula with its own field is only wrong once the user leaves it there
    const mistakes = $derived.by(() => {
        if (details.result?.kind !== "mistakes" || (canSetOnce && isVisited)) {
            return [];
        }
        return details.result.mistakes;
    });
    const messages = $derived([...new Set(mistakes.map(({ message }) => message))]); // a wrong name can be there twice
    const calculation = $derived.by(() => {
        const number = details.result?.kind === "number" ? details.result.number : numberOnce;
        if (formula === undefined || number === undefined) {
            return null;
        }
        const numbers = new Map(details.fields.map(({ key, number }) => [key, number ?? undefined]));
        return `${fillInNumbers(writeOnOneLine(formula), details.key, (key) => numbers.get(key))} = ${number}`;
    });

    onMount(() => {
        editor = buildFormulaEditor(host, shownText, {
            label,
            readDetails: () => details,
            canSetOnce: () => onSetOnce !== undefined,
            onInput: update,
            onEnter: setOnce,
            onFinish: finish,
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

    // tells whether the formula gives a number to set
    function setOnce(): boolean {
        if (numberOnce === undefined || onSetOnce === undefined) {
            return false;
        }
        onSetOnce(numberOnce);
        return true;
    }

    // as a click elsewhere does. The selected row then takes the keys
    function finish(): void {
        setOnce();
        editor?.contentDOM.blur();
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
            isVisited = false;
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
    onfocusin={() => (isVisited = true)}
    onfocusout={endVisit}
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
{/if}
{#if calculation !== null}
    <p class="text-muted-foreground line-clamp-4 font-mono text-xs wrap-anywhere">{calculation}</p>
{/if}
{#if canSetOnce}
    <p class="text-muted-foreground text-xs">
        <!-- a press leaves the cursor in the editor, as Enter does -->
        <button
            type="button"
            class="text-link cursor-pointer hover:underline"
            onmousedown={(event) => event.preventDefault()}
            onclick={setOnce}
        >
            Set to {numberOnce}
        </button>
        or press Enter. No formula is saved, as it uses its own field.
    </p>
{:else if numberOnce !== undefined}
    <p class="text-muted-foreground text-xs">
        To change one number, clear the formula and type this in the box of the number.
    </p>
{/if}
