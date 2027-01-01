<script lang="ts">
    import Textarea from "../controls/Textarea.svelte";
    import { readOptions } from "./options-text";

    interface Props {
        id: string;
        /** Undefined for none. */
        options: readonly string[] | undefined;
        /** Text in an empty box. */
        placeholder?: string;
        /** Receives the options after a change, undefined for none. */
        onInput: (options: readonly string[] | undefined) => void;
    }

    let { id, options, placeholder = "light\ndark", onInput }: Props = $props();

    // typed text, which may end in a new line. Shown until the options change elsewhere or the box is left
    let draft = $state.raw<string | null>(null);

    const shownText = $derived(draft !== null && isSame(readOptions(draft), options) ? draft : joinOptions(options));

    function update(typed: string): void {
        draft = typed;
        const newOptions = readOptions(typed);
        if (!isSame(newOptions, options)) {
            onInput(newOptions);
        }
    }

    function dropDraft(event: FocusEvent): void {
        if (document.activeElement !== event.currentTarget) {
            draft = null; // still active when only the window lost the focus
        }
    }

    function isSame(left: readonly string[] | undefined, right: readonly string[] | undefined): boolean {
        return joinOptions(left) === joinOptions(right);
    }

    function joinOptions(list: readonly string[] | undefined): string {
        return list?.join("\n") ?? "";
    }
</script>

<Textarea
    {id}
    class="max-h-60 min-h-24"
    spellcheck="false"
    {placeholder}
    value={shownText}
    oninput={(event) => update(event.currentTarget.value)}
    onblur={dropDraft}
/>
