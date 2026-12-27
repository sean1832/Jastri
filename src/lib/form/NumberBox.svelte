<script lang="ts">
    import Input from "../controls/Input.svelte";
    import { isNumberText } from "../document/json";

    interface Props {
        id: string;
        /** Name of the value, for the message. */
        label: string;
        /** Number as written in the file. Empty for a cleared box. */
        text: string;
        /** Receives a JSON number, or an empty text. */
        onInput: (text: string) => void;
    }

    // "-", "1." and "1e" are on the way to a number
    const NUMBER_START = /^-?(?:(?:0|[1-9]\d*)(?:\.\d*)?(?:[eE][+-]?\d*)?)?$/;

    let { id, label, text, onInput }: Props = $props();

    // typed text that is not a number, shown until the value changes or the box is left
    let draft = $state.raw<{ typed: string; oldText: string } | null>(null);

    const shownText = $derived(draft !== null && draft.oldText === text ? draft.typed : text);
    const isWrong = $derived(shownText !== text && !NUMBER_START.test(shownText));

    function update(typed: string): void {
        const trimmed = typed.trim(); // pasted spaces
        if (trimmed === "" || isNumberText(trimmed)) {
            draft = null;
            onInput(trimmed);
            return;
        }
        draft = { typed, oldText: text };
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    // a draft is not in the document, so the undo of the app would skip it and change another value
    function undoDraft(event: KeyboardEvent): void {
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (!isUndo || shownText === text) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        draft = null;
    }
</script>

<Input
    {id}
    inputmode="decimal"
    autocomplete="off"
    placeholder="Empty"
    value={shownText}
    aria-invalid={isWrong}
    aria-describedby={isWrong ? `${id}-message` : undefined}
    oninput={(event) => update(event.currentTarget.value)}
    onblur={dropDraft}
    onkeydown={undoDraft}
/>
{#if isWrong}
    <p
        id={`${id}-message`}
        role="alert"
        class="border-destructive bg-destructive/10 w-fit max-w-full rounded-sm border px-2 py-1 wrap-anywhere"
    >
        {label} must be a number, such as 12 or -0.5.
    </p>
{/if}
