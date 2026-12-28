<script lang="ts">
    import Input from "../controls/Input.svelte";
    import Textarea from "../controls/Textarea.svelte";

    interface Props {
        id: string;
        text: string;
        /** Whether a short text has a tall box too. A text with line breaks always has one. */
        isMultiline?: boolean;
        placeholder?: string;
        /** Id of the message that says what is wrong with the text. Undefined when nothing is. */
        messageId?: string;
        class?: string;
        onInput: (text: string) => void;
    }

    let {
        id,
        text,
        isMultiline = false,
        placeholder = "Empty",
        messageId,
        class: className,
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
        class={className}
        value={text.replaceAll("\r\n", "\n")}
        {placeholder}
        aria-invalid={messageId !== undefined}
        aria-describedby={messageId}
        oninput={(event) => onInput(restoreLineEndings(event.currentTarget.value))}
    />
{:else}
    <Input
        {id}
        class={className}
        value={text}
        {placeholder}
        aria-invalid={messageId !== undefined}
        aria-describedby={messageId}
        oninput={(event) => onInput(event.currentTarget.value)}
    />
{/if}
