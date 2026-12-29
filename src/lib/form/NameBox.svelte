<script lang="ts">
    import { onDestroy, tick } from "svelte";
    import Input from "../controls/Input.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { renameField } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Field, GroupValue } from "../document/value";
    import { findNameProblem } from "./field-name";
    import { buildVisit } from "./visit";

    interface Props {
        /** Field to rename. */
        field: Field;
        /** Label of the field. It shows until the user goes into the box. Undefined for the key. */
        label?: string;
        /** Group that holds the field. */
        group: GroupValue;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Visit that added the field. Naming it is then part of the same undo step. */
        addVisit?: number;
        /** The user pressed Enter. */
        onDone: () => void;
        /** The user pressed Escape. The name is back as it was. */
        onCancel: () => void;
        /** The box lost the focus or went away. */
        onLeave?: () => void;
    }

    interface Draft {
        readonly typed: string;
        readonly key: string; // key in the document while this is typed
        readonly problem: string | null;
    }

    let { field, label, group, onEdit, addVisit, onDone, onCancel, onLeave }: Props = $props();

    let visit = 0;
    let start: Field | null = null; // as it was when the visit started
    let draft = $state.raw<Draft | null>(null);
    let isVisited = $state(false);

    // an undo changes the key, the typed text is then out of date
    const currentDraft = $derived(draft !== null && draft.key === field.key ? draft : null);
    const shownName = $derived(isVisited ? (currentDraft?.typed ?? field.key) : (label ?? field.key));
    const problem = $derived(currentDraft?.problem ?? null);
    const boxId = $derived(`name-${field.value.id}`);

    onDestroy(() => onLeave?.()); // an undo can remove the field while its name is open

    function startVisit(event: FocusEvent & { currentTarget: HTMLInputElement }): void {
        if (start !== null) {
            return; // back from another window
        }
        visit = addVisit ?? buildVisit();
        start = field;
        isVisited = true;
        if (label !== undefined) {
            void selectKey(event.currentTarget);
        }
    }

    // the key takes the place of the label, and the cursor would be at its end
    async function selectKey(box: HTMLInputElement): Promise<void> {
        await tick();
        box.select();
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement === event.currentTarget) {
            return; // only the window lost the focus
        }
        if (problem !== null) {
            restore(); // not the half of a name that was typed before the problem
        }
        draft = null;
        start = null;
        isVisited = false;
        onLeave?.();
    }

    function update(typed: string): void {
        const key = typed.trim();
        const newProblem = findNameProblem(key, field, group);
        if (newProblem !== null) {
            draft = { typed, key: field.key, problem: newProblem };
            return;
        }
        rename(key);
        draft = { typed, key, problem: null };
    }

    function rename(key: string): void {
        if (key === field.key) {
            return;
        }
        const { id } = field.value;
        const keySource = key === start?.key ? start.keySource : undefined;
        onEdit((document) => renameField(document, id, key, keySource), visit);
    }

    function restore(): void {
        rename(start?.key ?? field.key);
        draft = null;
    }

    function runKey(event: KeyboardEvent): void {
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
            onCancel();
            return;
        }
        if (problem === null) {
            onDone();
        }
    }
</script>

<ValidationMessage
    id={`${boxId}-message`}
    text={problem}
    class="grid grid-cols-[minmax(0,1fr)]"
    messageClass="max-w-60"
>
    <!-- gives the box the width of its text, not every web view has field-sizing. Size 1 drops the default width -->
    <span
        class="invisible col-start-1 row-start-1 h-7 overflow-hidden border pr-3 pl-1.75 font-semibold whitespace-pre"
        aria-hidden="true"
    >
        {shownName}
    </span>
    <Input
        id={boxId}
        size={1}
        class="text-accent-foreground hover:border-input focus:bg-box aria-invalid:border-destructive col-start-1 row-start-1 border-transparent bg-transparent font-semibold text-ellipsis"
        value={shownName}
        placeholder={'""'}
        data-tooltip={field.key}
        aria-label={`Name of ${field.key}`}
        aria-invalid={problem !== null}
        aria-describedby={problem === null ? undefined : `${boxId}-message`}
        autocomplete="off"
        spellcheck="false"
        tabindex={-1}
        onfocus={startVisit}
        onblur={endVisit}
        oninput={(event) => update(event.currentTarget.value)}
        onkeydown={runKey}
    />
</ValidationMessage>
