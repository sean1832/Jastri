<script lang="ts">
    import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
    import { toast } from "svelte-sonner";
    import Button from "../controls/Button.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { isUrlStart, readUrl } from "../document/url-text";
    import TextBox from "./TextBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than a web address. */
        text: string;
        /** Text in an empty box. */
        placeholder: string;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        onInput: (text: string) => void;
        /** Open a web address in the browser of the user. */
        onOpenWebPage: (url: string) => Promise<void>;
    }

    let { id, label, text, placeholder, problem, onInput, onOpenWebPage }: Props = $props();

    let isInUse = $state(false);

    const url = $derived(readUrl(text));
    const isUnfinished = $derived(isInUse && text !== "" && isUrlStart(text));
    const message = $derived(isUnfinished ? null : problem);

    function leave(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isInUse = false; // still active when only the window lost the focus
        }
    }

    async function openPage(): Promise<void> {
        if (url === null) {
            return;
        }
        try {
            await onOpenWebPage(url);
        } catch {
            toast("Could not open the web page.", { id: "web-page" });
        }
    }
</script>

<ValidationMessage id={`${id}-message`} text={message}>
    <div role="presentation" onfocusin={() => (isInUse = true)} onfocusout={leave}>
        <!-- always with controls, or the box would be another one once the address is complete, and lose the focus -->
        <TextBox
            {id}
            {text}
            {placeholder}
            hasSpellCheck={false}
            messageId={message === null ? undefined : `${id}-message`}
            controls={openButton}
            {onInput}
        />
    </div>
</ValidationMessage>

{#snippet openButton()}
    {#if url !== null}
        <Button
            id={`${id}-open`}
            variant="ghost"
            class="text-muted-foreground size-6 p-0"
            data-tooltip="Open in the browser"
            aria-label={`Open ${label} in the browser`}
            onclick={() => void openPage()}
        >
            <ExternalLinkIcon />
        </Button>
    {/if}
{/snippet}
