<script lang="ts">
    import { onDestroy } from "svelte";
    import Input from "../controls/Input.svelte";
    import { findCommand } from "../controls/shortcuts";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { findFieldShape, renameField } from "../document/edits";
    import type { Edit } from "../document/edits";
    import { splitKey } from "../document/search";
    import type { SearchQuery } from "../document/search";
    import { EMPTY_SHAPE } from "../document/shape";
    import type { Field, ObjectValue } from "../document/value";
    import { findNameProblem, REPEATED_NAME_MESSAGE } from "./field-name";
    import MarkedKey from "./MarkedKey.svelte";
    import RequiredMark from "./RequiredMark.svelte";
    import { holdNameWidth } from "./row-grid";
    import { buildVisit } from "./visit";

    interface Props {
        /** Id of the box. The one in the row of the field by default. */
        id?: string;
        /** Class of the text, such as its size. */
        class?: string;
        /** Field to rename. */
        field: Field;
        /** Object that holds the field. */
        object: ObjectValue;
        /** Whether an earlier field of the object has the same name. */
        isRepeated: boolean;
        /** Whether the field must not be blank. */
        isRequired: boolean;
        /** Text to mark in the name while it is not edited. Null marks nothing. */
        searchQuery: SearchQuery | null;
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

    let {
        id,
        class: className,
        field,
        object,
        isRepeated,
        isRequired,
        searchQuery,
        onEdit,
        addVisit,
        onDone,
        onCancel,
        onLeave,
    }: Props = $props();

    let visit = 0;
    let start: Field | null = null; // as it was when the visit started
    let startShape = EMPTY_SHAPE; // its settings, as a key typed on the way may belong to other fields
    let releaseNameWidth: (() => void) | null = null;
    let draft = $state.raw<Draft | null>(null);

    // an undo changes the key, the typed text is then out of date
    const currentDraft = $derived(draft !== null && draft.key === field.key ? draft : null);
    const shownName = $derived(currentDraft?.typed ?? field.key);
    const typedProblem = $derived(currentDraft?.problem ?? null); // not in the document
    const problem = $derived(typedProblem ?? (isRepeated ? REPEATED_NAME_MESSAGE : null));
    const boxId = $derived(id ?? `name-${field.value.id}`);
    const isMarked = $derived(splitKey(shownName, searchQuery).some((part) => part.isMarked));

    // an undo can remove the field while its name is open
    onDestroy(() => {
        releaseNameWidth?.();
        onLeave?.();
    });

    function startVisit(event: FocusEvent & { currentTarget: HTMLElement }): void {
        if (start !== null) {
            return; // back from another window
        }
        visit = addVisit ?? buildVisit();
        start = field;
        const rows = event.currentTarget.closest<HTMLElement>("[data-rows]");
        releaseNameWidth = rows === null ? null : holdNameWidth(rows);
    }

    function endVisit(event: FocusEvent): void {
        if (document.activeElement === event.currentTarget) {
            return; // only the window lost the focus
        }
        if (typedProblem !== null) {
            restore(); // not the half of a name that was typed before the problem
        }
        draft = null;
        start = null;
        releaseNameWidth?.();
        releaseNameWidth = null;
        onLeave?.();
    }

    function update(typed: string): void {
        const key = typed.trim();
        const newProblem = findNameProblem(key, field, object);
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
        const { id: valueId } = field.value;
        const keySource = key === start?.key ? start.keySource : undefined;
        const isFirst = field.key === start?.key; // again after an undo
        onEdit((document) => {
            if (isFirst) {
                startShape = findFieldShape(document, valueId);
            }
            return renameField(document, valueId, key, keySource, startShape);
        }, visit);
    }

    function restore(): void {
        rename(start?.key ?? field.key);
        draft = null;
    }

    function runKey(event: KeyboardEvent): void {
        const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (isUndo && typedProblem !== null) {
            // the typed name is not in the document, the undo of the app would change something else too
            event.preventDefault();
            event.stopPropagation();
            restore();
            return;
        }
        if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) {
            return;
        }
        if (findCommand("row", event) !== null) {
            return; // the row takes it, and the name is kept as the box loses the focus
        }
        event.preventDefault();
        if (event.key === "Escape") {
            restore();
            onCancel();
            return;
        }
        if (typedProblem === null) {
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
    <!-- shows the marks too, as a box cannot. The background of the focused box covers it -->
    <span
        class={[
            "text-accent-foreground col-start-1 row-start-1 flex h-7 items-center border border-transparent pl-1.75 font-semibold whitespace-pre",
            isRequired ? "pr-2.25" : "pr-3",
            !isMarked && "invisible",
            className,
        ]}
        aria-hidden="true"
    >
        <!-- centered with this line height, as the web view does in a box. Any other moves the text by a pixel -->
        <span class="min-w-0 overflow-hidden leading-[normal] text-ellipsis">
            <MarkedKey text={shownName} {searchQuery} />
        </span>
        {#if isRequired}
            <RequiredMark />
        {/if}
    </span>
    <Input
        id={boxId}
        size={1}
        class={[
            "text-accent-foreground hover:border-input focus:bg-box aria-invalid:border-destructive col-start-1 row-start-1 border-transparent bg-transparent font-semibold text-ellipsis",
            isMarked && "not-focus:text-transparent",
            isRequired && "not-focus:pr-4", // the mark shows there
            className,
        ]
            .filter(Boolean)
            .join(" ")}
        value={shownName}
        placeholder={'""'}
        data-tooltip={isRequired ? `${field.key}, required` : field.key}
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
