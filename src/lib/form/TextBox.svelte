<script lang="ts">
    import Input from "../controls/Input.svelte";
    import Textarea from "../controls/Textarea.svelte";

    interface Props {
        id: string;
        text: string;
        onInput: (text: string) => void;
    }

    let { id, text, onInput }: Props = $props();

    let isMultiline = $state(false);

    // stays multiline once it was, or deleting the last line break would swap the box while typing
    $effect.pre(() => {
        if (/[\r\n]/.test(text)) {
            isMultiline = true;
        }
    });

    // a textarea turns every \r\n into \n
    function restoreLineEndings(typed: string): string {
        return text.includes("\r\n") ? typed.replaceAll("\n", "\r\n") : typed;
    }
</script>

{#if isMultiline}
    <Textarea
        {id}
        value={text.replaceAll("\r\n", "\n")}
        placeholder="Empty"
        oninput={(event) => onInput(restoreLineEndings(event.currentTarget.value))}
    />
{:else}
    <Input {id} value={text} placeholder="Empty" oninput={(event) => onInput(event.currentTarget.value)} />
{/if}
