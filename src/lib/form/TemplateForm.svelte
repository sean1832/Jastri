<script lang="ts">
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import Popover from "../controls/Popover.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Template } from "../document/template";
    import { findTemplateNameProblem } from "./template-name";

    interface Props {
        /** Button the form hangs from. */
        anchor: HTMLElement;
        /** Templates of the file. A new one needs another name. */
        templates: readonly Template[];
        /** Receives the name of the new template. */
        onMake: (name: string) => void;
        /** Runs on Escape, before `onClose`. */
        onEscape: () => void;
        onClose: () => void;
    }

    let { anchor, templates, onMake, onEscape, onClose }: Props = $props();

    let typed = $state("");
    let hasTried = $state(false); // an empty box is no mistake before that

    const name = $derived(typed.trim());
    const problem = $derived(name !== "" || hasTried ? findTemplateNameProblem(name, templates) : null);

    function submit(event: SubmitEvent): void {
        event.preventDefault();
        hasTried = true;
        if (findTemplateNameProblem(name, templates) !== null) {
            document.getElementById("template-name")?.focus(); // the message shows while the box has the focus
            return;
        }
        onClose();
        onMake(name);
    }
</script>

<Popover label="Make template" {anchor} align="end" class="w-60 p-3" {onEscape} {onClose}>
    <form class="grid gap-1" onsubmit={submit}>
        <label for="template-name">Template name</label>
        <ValidationMessage id="template-name-message" text={problem}>
            <Input
                id="template-name"
                aria-invalid={problem !== null}
                aria-describedby={problem === null ? undefined : "template-name-message"}
                autocomplete="off"
                spellcheck="false"
                value={typed}
                oninput={(event) => (typed = event.currentTarget.value)}
            />
        </ValidationMessage>
        <Button type="submit" variant="primary" class="mt-2 justify-self-end">Make template</Button>
    </form>
</Popover>
