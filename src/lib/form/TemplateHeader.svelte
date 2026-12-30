<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import type { Template } from "../document/template";
    import { findTemplateNameProblem } from "./template-name";
    import { buildVisit } from "./visit";

    interface Props {
        /** Name of the file. */
        fileName: string;
        /** Template on screen. */
        template: Template;
        /** Other templates of the file. The name must differ from theirs. */
        otherTemplates: readonly Template[];
        /** Show the data again. */
        onBack: () => void;
        /** Receives the new name. Renames with the same visit are one undo step. */
        onRename: (name: string, visit: number) => void;
        /** Look for values that could follow the template. */
        onFindMatches: () => void;
        onDelete: () => void;
    }

    interface Draft {
        readonly typed: string;
        readonly name: string; // name in the document while this is typed
    }

    let { fileName, template, otherTemplates, onBack, onRename, onFindMatches, onDelete }: Props = $props();

    let visit = 0;
    let startName: string | null = null; // null outside a visit
    let draft = $state.raw<Draft | null>(null);

    // an undo changes the name, the typed text is then out of date
    const shownName = $derived(draft !== null && draft.name === template.name ? draft.typed : template.name);
    const problem = $derived(findTemplateNameProblem(shownName.trim(), otherTemplates));

    function startVisit(): void {
        if (startName !== null) {
            return; // back from another window
        }
        visit = buildVisit();
        startName = template.name;
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement === event.currentTarget) {
            return; // only the window lost the focus
        }
        if (problem !== null) {
            restore(); // not the half of a name that was typed before the problem
        }
        draft = null;
        startName = null;
    }

    function update(typed: string): void {
        const name = typed.trim();
        if (findTemplateNameProblem(name, otherTemplates) !== null) {
            draft = { typed, name: template.name };
            return;
        }
        onRename(name, visit);
        draft = { typed, name };
    }

    function restore(): void {
        onRename(startName ?? template.name, visit);
        draft = null;
    }

    function runKey(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (isUndo && problem !== null) {
            // the problem is not in the document, the undo of the app would change something else too
            event.preventDefault();
            event.stopPropagation();
            restore();
            return;
        }
        if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) {
            return;
        }
        event.preventDefault();
        if (event.key === "Escape") {
            restore();
        }
        if (problem === null) {
            event.currentTarget.blur();
        }
    }
</script>

<div class="bg-background sticky top-0 z-10 border-b">
    <div class="mx-auto flex h-11 max-w-[900px] items-center gap-1.5 px-9.5">
        <button
            id="template-back"
            type="button"
            class="text-link max-w-60 cursor-pointer truncate rounded-sm hover:underline"
            data-tooltip={`Back to ${fileName}`}
            aria-label={`Back to ${fileName}`}
            onclick={onBack}
        >
            {fileName}
        </button>
        <ChevronRightIcon class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        <ValidationMessage id="template-title-message" text={problem} class="w-60 min-w-0">
            <Input
                id="template-title"
                class="text-accent-foreground hover:border-input focus:bg-box aria-invalid:border-destructive border-transparent bg-transparent font-semibold text-ellipsis"
                value={shownName}
                aria-label="Template name"
                aria-invalid={problem !== null}
                aria-describedby={problem === null ? undefined : "template-title-message"}
                autocomplete="off"
                spellcheck="false"
                onfocus={startVisit}
                onblur={endVisit}
                oninput={(event) => update(event.currentTarget.value)}
                onkeydown={runKey}
            />
        </ValidationMessage>
        <Button id="template-matches" class="ml-auto shrink-0" onclick={onFindMatches}>Find matches</Button>
        <Button variant="destructive" class="shrink-0" aria-label="Delete template" onclick={onDelete}>Delete</Button>
    </div>
</div>
