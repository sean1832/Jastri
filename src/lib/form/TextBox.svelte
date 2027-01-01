<script lang="ts">
    import type { Snippet } from "svelte";
    import Input from "../controls/Input.svelte";
    import Textarea from "../controls/Textarea.svelte";

    interface Props {
        id: string;
        text: string;
        /** Text in an empty box. */
        placeholder?: string;
        /** Whether a short text has a tall box too. A text with line breaks always has one. */
        isMultiline?: boolean;
        /** Whether the words in a short text are checked. */
        hasSpellCheck?: boolean;
        /** Id of the message that says what is wrong with the text. Undefined when nothing is. */
        messageId?: string;
        /** Small icon or button inside the box of a short text, before the text. */
        start?: Snippet;
        /** Controls inside the box of a short text, after the text. */
        controls?: Snippet;
        onInput: (text: string) => void;
    }

    let {
        id,
        text,
        placeholder = "Empty",
        isMultiline = false,
        hasSpellCheck = true,
        messageId,
        start,
        controls,
        onInput,
    }: Props = $props();

    let hadLineBreak = $state(false);

    // stays tall once it was, or deleting the last line break would swap the box while typing
    $effect.pre(() => {
        if (/[\r\n]/.test(text)) {
            hadLineBreak = true;
        }
    });

    // a textarea turns every \r\n into \n
    function restoreLineEndings(typed: string): string {
        return text.includes("\r\n") ? typed.replaceAll("\n", "\r\n") : typed;
    }
</script>

{#if isMultiline || hadLineBreak}
    <Textarea
        {id}
        value={text.replaceAll("\r\n", "\n")}
        {placeholder}
        aria-invalid={messageId !== undefined}
        aria-describedby={messageId}
        oninput={(event) => onInput(restoreLineEndings(event.currentTarget.value))}
    />
{:else}
    <Input
        {id}
        value={text}
        {placeholder}
        aria-invalid={messageId !== undefined}
        aria-describedby={messageId}
        spellcheck={hasSpellCheck ? undefined : false}
        {start}
        {controls}
        oninput={(event) => onInput(event.currentTarget.value)}
    />
{/if}
