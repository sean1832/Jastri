<script lang="ts">
    import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
    import Button from "../controls/Button.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { buildIdentifier, isIdentifierStart } from "../document/identifier-text";
    import type { IdentifierStyle } from "../document/identifier-text";
    import TextBox from "./TextBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than an ID. */
        text: string;
        /** How the ID should be written. */
        identifierStyle: IdentifierStyle;
        /** Text in an empty box. */
        placeholder: string;
        /** Whether the user can ask for a new ID. */
        hasNewButton: boolean;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        onInput: (text: string) => void;
    }

    let { id, label, text, identifierStyle, placeholder, hasNewButton, problem, onInput }: Props = $props();

    let isInUse = $state(false);

    const isUnfinished = $derived(isInUse && text !== "" && isIdentifierStart(text, identifierStyle));
    const message = $derived(isUnfinished ? null : problem);

    function leave(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isInUse = false; // still active when only the window lost the focus
        }
    }

    function renew(): void {
        document.getElementById(id)?.focus(); // starts a visit, so the new ID is its own undo step
        onInput(buildIdentifier(identifierStyle));
    }
</script>

<ValidationMessage id={`${id}-message`} text={message}>
    <div role="presentation" onfocusin={() => (isInUse = true)} onfocusout={leave}>
        <TextBox
            {id}
            {text}
            {placeholder}
            hasSpellCheck={false}
            messageId={message === null ? undefined : `${id}-message`}
            controls={hasNewButton ? newButton : undefined}
            {onInput}
        />
    </div>
</ValidationMessage>

{#snippet newButton()}
    <Button
        id={`${id}-new`}
        variant="ghost"
        class="text-muted-foreground size-6 p-0"
        data-tooltip="New ID"
        aria-label={`New ID for ${label}`}
        onclick={renew}
    >
        <RefreshIcon />
    </Button>
{/snippet}
