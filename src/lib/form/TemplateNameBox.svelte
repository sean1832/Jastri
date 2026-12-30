<script lang="ts">
    import CornerDownLeftIcon from "@lucide/svelte/icons/corner-down-left";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Template } from "../document/template";
    import { findTemplateNameProblem } from "./template-name";

    interface Props {
        /** Templates of the file. A new one needs another name. */
        templates: readonly Template[];
        /** Receives the name of the new template. */
        onMake: (name: string) => void;
    }

    let { templates, onMake }: Props = $props();

    let typed = $state("");
    let hasTried = $state(false); // an empty box is no mistake before that

    const name = $derived(typed.trim());
    const problem = $derived(name !== "" || hasTried ? findTemplateNameProblem(name, templates) : null);

    function submit(event: SubmitEvent): void {
        event.preventDefault();
        hasTried = true;
        if (findTemplateNameProblem(name, templates) === null) {
            onMake(name);
        }
    }
</script>

<form class="min-w-0 flex-1" onsubmit={submit}>
    <ValidationMessage id="template-name-message" text={problem}>
        <Input
            id="template-name"
            placeholder="Template name"
            aria-label="Template name"
            aria-invalid={problem !== null}
            aria-describedby={problem === null ? undefined : "template-name-message"}
            autocomplete="off"
            spellcheck="false"
            value={typed}
            oninput={(event) => (typed = event.currentTarget.value)}
        >
            {#snippet controls()}
                <!-- a press leaves the cursor in the box, for a name that does not fit -->
                <Button
                    type="submit"
                    variant="ghost"
                    class="text-muted-foreground size-6 p-0"
                    data-tooltip="Create"
                    data-tooltip-keys="Enter"
                    aria-label="Create template"
                    tabindex={-1}
                    onmousedown={(event) => event.preventDefault()}
                >
                    <CornerDownLeftIcon />
                </Button>
            {/snippet}
        </Input>
    </ValidationMessage>
</form>
