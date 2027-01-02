<script lang="ts">
    import XIcon from "@lucide/svelte/icons/x";
    import { onDestroy, tick, untrack } from "svelte";
    import type { Snippet } from "svelte";
    import type { SvelteSet } from "svelte/reactivity";
    import { toast } from "svelte-sonner";
    import Button from "../controls/Button.svelte";
    import QuestionDialog from "../controls/QuestionDialog.svelte";
    import type { Choice, Question } from "../controls/QuestionDialog.svelte";
    import {
        findCopiesWith,
        findCopyFields,
        findDefaultValue,
        findFillableFields,
        findMovableCopies,
        findRenamableCopies,
        findTemplateField,
        isSameField,
        moveCopyFields,
        removeCopyFields,
        renameCopyFields,
    } from "../document/copy-fields";
    import type { TemplateField } from "../document/copy-fields";
    import type { JastriDocument } from "../document/document";
    import { findParent } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { FoundProblem, ProblemList } from "../document/problems";
    import { replaceInResults } from "../document/replace";
    import type { Replacement } from "../document/replace";
    import { findNextResult, findSearchResults } from "../document/search";
    import type { SearchDirection, SearchQuery, SearchResult } from "../document/search";
    import { deleteTemplate, renameTemplate } from "../document/template-edits";
    import { buildTemplatePage, editTemplatePage } from "../document/template-page";
    import type { PathStyle } from "../document/file-path-text";
    import { changePathStyle } from "../document/file-paths";
    import { changeIdentifierStyle } from "../document/identifiers";
    import type { RestyledDocument } from "../document/identifiers";
    import type { IdentifierStyle } from "../document/identifier-text";
    import type { ValuePlace } from "../document/value-range";
    import CollapseButtons from "./CollapseButtons.svelte";
    import CopiesDialog from "./CopiesDialog.svelte";
    import { focusFirst } from "./focus";
    import { buildPathStyleMessage } from "./file-note";
    import { buildIdentifierMessage } from "./identifier-message";
    import Form from "./Form.svelte";
    import { findRowsToClose, findRowsToOpen } from "./open-rows";
    import MatchesDialog from "./MatchesDialog.svelte";
    import PinnedHeading from "./PinnedHeading.svelte";
    import { buildProblemMarks } from "./problem-marks";
    import { leaveOutBlankField } from "./remembered-field";
    import ProblemsPanel from "./ProblemsPanel.svelte";
    import { buildReplaceMessage } from "./replace-message";
    import { findShownSelection } from "./row-selection";
    import type { RowSelection } from "./row-selection";
    import SearchBar from "./SearchBar.svelte";
    import type { ReplaceProblem } from "./SearchBar.svelte";
    import { findSearchSpace } from "./search-space";
    import SidePanel from "./SidePanel.svelte";
    import TemplateHeader from "./TemplateHeader.svelte";
    import type { SystemAccess } from "./system-access";
    import { buildCopiesQuestion, buildUpdateMessage } from "./update-message";

    interface Props {
        /** Name of the file. */
        fileName: string;
        document: JastriDocument;
        /** Key of the template on screen. Null for the data. */
        templateKey: string | null;
        /** Ids of the open objects and lists. */
        openIds: SvelteSet<number>;
        /** Whether the rows are on screen. The JSON can take their place. */
        isFormShown: boolean;
        onShowForm: () => void;
        /** The file as text, right of the rows. */
        json?: Snippet;
        /** Messages about the file, above the form and the JSON. */
        notices: Snippet;
        /** Whether the JSON holds a draft. The form then shows the last document, and cannot be edited. */
        hasDraft: boolean;
        /** Go to the line of the draft that must be fixed. */
        onGoToMistake: () => void;
        /** Go to a field or item in the JSON, by the id of its value. */
        onGoToValue: (valueId: number) => void;
        /** Id of the value in the selected row. Null when no row is selected. */
        selectedId: number | null;
        /** Receives null when the focus goes to an Add button, which is not a row. */
        onSelect: (id: number | null) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Take back the last edit. */
        onUndo: () => void;
        /** Receives the key of the template to show. Null for the data. */
        onShowTemplate: (key: string | null) => void;
        /** Gives the text on the clipboard, empty without any. */
        onReadClipboard: () => Promise<string>;
        /** What a box can ask of the system. */
        systemAccess: SystemAccess;
        /** Area that scrolls. */
        page?: HTMLElement;
        /** Receives the distance the page is scrolled down, in pixels. */
        onScroll: (scrollTop: number) => void;
        /** Problems of the data. */
        problemList: ProblemList;
        /** Height of the problems panel, in pixels. Null while it is closed. */
        problemsHeight: number | null;
        /** Receives the new height of the problems panel, in pixels. */
        onResizeProblems: (height: number) => void;
        /** Null while the search bar is not over the form. */
        searchQuery: SearchQuery | null;
        onSearch: (query: SearchQuery) => void;
        onCloseSearch: () => void;
        /** Text to put in the place of the searched one. Null while the row for it is closed. */
        replaceText: string | null;
        onToggleReplace: () => void;
        onReplaceTextChange: (text: string) => void;
        /** Width of the side panel, in pixels. Null while it is closed. */
        panelWidth: number | null;
        onOpenPanel: () => void;
        /** Receives the new width of the side panel, in pixels. */
        onResizePanel: (width: number) => void;
    }

    /** A field to edit in every copy of its template. */
    interface CopiesView {
        readonly field: TemplateField;
        /** Whether it opens with only the copies that lack the field. */
        readonly isFiltered: boolean;
    }

    /** The message after a template got new fields. */
    interface UpdateToast {
        readonly id: string | number;
        /** First of the new fields. */
        readonly field: TemplateField;
    }

    /** Where a visit of a template page started. */
    interface VisitStart {
        readonly visit?: number;
        readonly document: JastriDocument;
    }

    /** A change of a template that its copies could get too. */
    interface CopiesChange {
        readonly title: string;
        readonly variant: Choice["variant"];
        readonly start: VisitStart;
        readonly edit: Edit;
    }

    const EXPANDED_ROWS_MAX = 2000; // take about 0.4 s to draw, and 4000 more than 1 s

    let {
        fileName,
        document,
        templateKey,
        openIds,
        isFormShown,
        onShowForm,
        json,
        notices,
        hasDraft,
        onGoToMistake,
        onGoToValue,
        selectedId,
        onSelect,
        onEdit,
        onUndo,
        onShowTemplate,
        onReadClipboard,
        systemAccess,
        page = $bindable(),
        onScroll,
        problemList,
        problemsHeight,
        onResizeProblems,
        searchQuery,
        onSearch,
        onCloseSearch,
        replaceText,
        onToggleReplace,
        onReplaceTextChange,
        panelWidth,
        onOpenPanel,
        onResizePanel,
    }: Props = $props();

    let form = $state<Form>();
    let searchBar = $state<HTMLElement>();
    let question = $state.raw<Question | null>(null);
    let copiesView = $state.raw<CopiesView | null>(null);
    let updateToast = $state.raw<UpdateToast | null>(null);
    let isFindingMatches = $state(false);
    let rowSelection = $state.raw<RowSelection | null>(null); // only holds while its active row is the selected one
    let visitStart: VisitStart | null = null;
    let editedDocument: JastriDocument | null = null; // after the last edit of a template page

    const templates = $derived(document.schema.templates);
    const template = $derived(templates.find(({ key }) => key === templateKey));
    const content = $derived(template === undefined ? document : buildTemplatePage(document, template));
    const copiesTemplate = $derived(templates.find(({ key }) => key === copiesView?.field.templateKey));
    const copiesDefault = $derived(copiesView === null ? undefined : findDefaultValue(templates, copiesView.field));

    const selectedRows = $derived.by(() => {
        if (rowSelection === null || rowSelection.activeId !== selectedId) {
            return null;
        }
        return findShownSelection(content.root, openIds, rowSelection);
    });
    const selectedIds: ReadonlySet<number> = $derived(
        selectedRows?.ids ?? new Set(selectedId === null ? [] : [selectedId]),
    );

    const problemMarks = $derived(buildProblemMarks(problemList.problems));

    const searchResults = $derived(searchQuery === null ? [] : findSearchResults(content.root, searchQuery));
    const resultIndex = $derived(searchResults.findIndex(({ valueId }) => valueId === selectedId));

    const hasLockedKeys = $derived(template === undefined && document.schema.isLocked);
    const replaceProblem = $derived.by((): ReplaceProblem | null => {
        if (hasDraft) {
            return "draft";
        }
        if (template !== undefined) {
            return "template";
        }
        if (hasLockedKeys && searchQuery?.scope !== "values") {
            return "lockedKeys";
        }
        return null;
    });

    const searchSpacePixels = $derived.by(() => {
        if (searchQuery === null) {
            return 0;
        }
        return findSearchSpace(replaceText !== null, replaceProblem !== null);
    });
    let oldSearchSpacePixels = untrack(() => searchSpacePixels);

    // undo may take a new field out of its template again
    $effect(() => {
        if (copiesView !== null && copiesDefault === undefined) {
            copiesView = null;
        }
        if (updateToast !== null && findDefaultValue(templates, updateToast.field) === undefined) {
            dismissUpdateToast();
        }
    });

    // another row was selected, such as by a search
    $effect(() => {
        if (rowSelection !== null && rowSelection.activeId !== selectedId) {
            rowSelection = null;
        }
    });

    // the space above the rows follows the height of the search bar, and the rows stay where they are
    $effect.pre(() => {
        if (searchSpacePixels === oldSearchSpacePixels || page === undefined) {
            return;
        }
        const top = page.scrollTop + searchSpacePixels - oldSearchSpacePixels;
        oldSearchSpacePixels = searchSpacePixels;
        void tick().then(() => page?.scrollTo({ top }));
    });

    onDestroy(dismissUpdateToast); // its button needs this form

    /**
     * Select another search result, and open the objects and lists around it. Does nothing without results.
     *
     * @param direction - Way to go from the selected row.
     */
    export async function goToResult(direction: SearchDirection): Promise<void> {
        const { root } = content;
        const result = findNextResult(root, searchResults, selectedId, direction);
        if (result === undefined) {
            return;
        }
        const row = await showRow(result);
        if (row === null) {
            return; // the root is a primitive value, always on screen
        }
        onSelect(result.valueId);
        // typing goes on in the search bar, but never in the box of another row
        if (window.document.activeElement?.closest("[role=search]") == null) {
            row.focus({ preventScroll: true });
        }
    }

    /**
     * Bring a row on screen, and open the objects and lists around it. Neither the focus nor the selection changes.
     *
     * @param place - Value of the row.
     * @returns Row, null for a value without one.
     */
    export async function showRow(place: ValuePlace): Promise<HTMLElement | null> {
        await form?.showValue(place);
        const row = window.document.getElementById(`row-${place.valueId}`);
        if (row !== null) {
            scrollToRow(row);
        }
        return row;
    }

    /**
     * Open an object or list, and bring its heading to the top of the page with the focus.
     *
     * @param place - Object or list to go to.
     */
    export async function goToHeading(place: ValuePlace): Promise<void> {
        openIds.add(place.valueId);
        await form?.showValue(place);
        const row = window.document.getElementById(`row-${place.valueId}`);
        row?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "start" }); // with a small gap, by the scroll padding of the page
    }

    // a selected row that goes with them hands its selection to the one it is in
    async function collapseAll(): Promise<void> {
        const { ids, holderId } = findRowsToClose(content.root, selectedId);
        const hasFocus = page?.contains(window.document.activeElement) === true;
        toast.dismiss("expand");
        for (const id of ids) {
            openIds.delete(id);
        }
        if (holderId !== undefined) {
            onSelect(holderId);
        }
        await tick();
        const row = window.document.getElementById(`row-${holderId ?? selectedId}`);
        if (row === null) {
            return;
        }
        if (hasFocus && holderId !== undefined) {
            row.focus({ preventScroll: true });
        }
        scrollToRow(row);
    }

    // from the top until there are too many rows
    async function expandAll(): Promise<void> {
        const { ids, isCutShort } = findRowsToOpen(content.root, EXPANDED_ROWS_MAX);
        for (const id of ids) {
            openIds.add(id);
        }
        if (isCutShort) {
            toast("The form is too large to expand completely. Some objects and lists stay closed.", { id: "expand" });
        }
        await tick();
        const row = window.document.getElementById(`row-${selectedId}`);
        if (row !== null) {
            scrollToRow(row);
        }
    }

    /** Look for values that could follow the template on screen. */
    export function findMatches(): void {
        isFindingMatches = true;
    }

    // clear of the search bar and the pinned heading, which cover the top of the page
    function scrollToRow(row: HTMLElement): void {
        const { top, bottom } = row.getBoundingClientRect();
        const barBottom = searchBar?.getBoundingClientRect().bottom ?? 0;
        if (page === undefined) {
            return;
        }
        const pageBox = page.getBoundingClientRect();
        const pageTop = pageBox.top + Number.parseFloat(getComputedStyle(page).scrollPaddingTop);
        if (top < Math.max(barBottom, pageTop) || bottom > pageBox.bottom) {
            row.scrollIntoView({ block: "center" });
        }
    }

    // a row that is no result yet is only shown, so the user sees what would change
    async function replaceSelected(): Promise<void> {
        const result = resultIndex === -1 ? undefined : searchResults[resultIndex];
        if (result !== undefined) {
            const replacement = replace([result]);
            if (replacement?.replacedCount === 0) {
                toast(buildReplaceMessage(replacement), { id: "replace" }); // else the row shows it
            }
            await tick();
        }
        await goToResult("next");
    }

    function replaceAll(): void {
        const replacement = replace(searchResults);
        if (replacement !== null) {
            toast(buildReplaceMessage(replacement), { id: "replace" });
        }
    }

    // null when nothing may be replaced
    function replace(results: readonly SearchResult[]): Replacement | null {
        if (searchQuery === null || replaceText === null || replaceProblem !== null) {
            return null;
        }
        const replacement = replaceInResults(document, searchQuery, results, replaceText);
        onEdit(() => replacement.document);
        return replacement;
    }

    function closeSearch(): void {
        onCloseSearch();
        const { id } = content.root;
        void focusFirst(`row-${selectedId}`, `add-${id}`, `value-${id}`);
    }

    // the lock says so in the same way
    function showDraftMessage(): void {
        if (hasDraft) {
            toast("Fix the JSON to edit the form.", { id: "draft" });
        }
    }

    async function goToProblem(problem: FoundProblem): Promise<void> {
        if (problem.isTextProblem === true) {
            onGoToMistake();
            return;
        }
        if (templateKey !== null) {
            onShowTemplate(null); // the problems are in the data
        }
        const valueId = problem.valueId ?? problem.containerIds.at(-1); // a missing field is not in the JSON
        if (!isFormShown && !hasDraft && valueId !== undefined) {
            onGoToValue(valueId);
            return;
        }
        onShowForm(); // the places in a draft are unknown
        await tick();
        await form?.goToProblem(problem);
    }

    function editContent(edit: Edit, visit?: number): void {
        if (template === undefined) {
            onEdit(edit, visit);
            return;
        }
        if (visitStart === null || visit === undefined || visitStart.visit !== visit) {
            visitStart = { visit, document };
        }
        const { key } = template;
        const start = visitStart.document;
        onEdit((current) => editTemplatePage(current, key, edit, start), visit);
        editedDocument = document;
    }

    // the side panel keeps the box of a cleared value while it is in use
    function leaveOutBlanks(valueIds: readonly number[], visit: number | undefined): void {
        if (valueIds.length > 0) {
            editContent((current) => valueIds.reduce(leaveOutBlank, current), visit);
        }
    }

    function leaveOutBlank(current: JastriDocument, valueId: number): JastriDocument {
        const object = findParent(current.root, valueId);
        const clearing = leaveOutBlankField(current, valueId, templateKey ?? undefined);
        if (object === undefined || clearing === null) {
            return current;
        }
        form?.keepRow(object.id, clearing.clearedField);
        return clearing.document;
    }

    function selectRows(selection: RowSelection | null): void {
        rowSelection = selection;
        if (selection !== null) {
            onSelect(selection.activeId);
        }
    }

    function restyleIdentifiers(styles: ReadonlyMap<number, IdentifierStyle>): void {
        let restyled: RestyledDocument = { document, changedCount: 0, linkCount: 0 };
        for (const [valueId, style] of styles) {
            const next = changeIdentifierStyle(restyled.document, valueId, style, templateKey ?? undefined);
            restyled = {
                document: next.document,
                changedCount: restyled.changedCount + next.changedCount,
                linkCount: restyled.linkCount + next.linkCount,
            };
        }
        onEdit(() => restyled.document);
        if (restyled.changedCount > 0) {
            toast(buildIdentifierMessage(restyled), { id: "identifiers" }); // most of them may be off screen
        }
    }

    function restylePaths(valueIds: readonly number[], style: PathStyle): void {
        const { folder } = systemAccess;
        let restyled = document;
        let changedCount = 0;
        for (const valueId of valueIds) {
            const next = changePathStyle(restyled, valueId, style, folder, templateKey ?? undefined);
            restyled = next.document;
            changedCount += next.changedCount;
        }
        onEdit(() => restyled);
        if (changedCount > 0) {
            toast(buildPathStyleMessage(changedCount), { id: "file-path" });
        }
    }

    // the user asked for the settings, so their first box takes the focus
    async function openSettings(id: number): Promise<void> {
        if (id !== content.root.id) {
            onSelect(id); // a root has no row
        }
        onOpenPanel();
        const [firstId = id] = selectedRows?.ids ?? []; // the boxes for several rows have the id of the first
        await focusFirst(
            `settings-${firstId}-options`,
            `settings-${firstId}-formula`,
            `settings-${firstId}-minimum`,
            `description-${firstId}`,
        );
    }

    function extendTemplate(edit: Edit, valueIds: readonly number[]): void {
        const newFields = valueIds.flatMap((id) => findTemplateField(content, id, templateKey ?? undefined) ?? []);
        editContent(edit);
        announceFields(newFields);
    }

    // tells how many copies lack the new fields of a template, and offers to fill them in
    function announceFields(newFields: readonly TemplateField[]): void {
        const extended = templates.find(({ key }) => key === newFields.at(0)?.templateKey);
        const lackingIds = new Set<number>();
        for (const field of newFields) {
            for (const { copyId, value } of findCopyFields(document, field)) {
                if (value === undefined) {
                    lackingIds.add(copyId);
                }
            }
        }
        if (extended === undefined || lackingIds.size === 0) {
            return;
        }
        dismissUpdateToast();
        const names = newFields.map(({ keys }) => keys.join(" > "));
        // a new object is filled in through the fields inside it, a new list not at all
        const fillable = findFillableFields(extended, templates).find((field) => {
            return newFields.some(({ keys }) => keys.every((key, index) => key === field.keys[index]));
        });
        const id = toast(buildUpdateMessage(names, extended.name, lackingIds.size), {
            action: fillable && {
                label: "Fill in",
                onClick: () => {
                    copiesView = { field: fillable, isFiltered: true };
                },
            },
        });
        updateToast = { id, field: newFields[0] };
    }

    function dismissUpdateToast(): void {
        if (updateToast !== null) {
            toast.dismiss(updateToast.id);
            updateToast = null;
        }
    }

    // the copies keep their fields when the template changes, unless the user says otherwise
    function settleFields(valueIds: readonly number[]): void {
        const [valueId] = valueIds; // several are all new, or all gone
        const start = visitStart;
        // an undo is no edit to ask about, and a name box that goes away still sees the document from before
        if (start === null || document !== editedDocument) {
            return;
        }
        visitStart = null; // a name box can tell twice that it closed
        const oldField = findPageField(start.document, valueId);
        const newField = findPageField(document, valueId);
        if (oldField === undefined) {
            announceFields(valueIds.flatMap((id) => findPageField(document, id) ?? []));
            return;
        }
        const oldKey = oldField.keys[oldField.keys.length - 1];
        if (newField === undefined) {
            const oldFields = valueIds.flatMap((id) => findPageField(start.document, id) ?? []);
            const copyIds = new Set(oldFields.flatMap((field) => [...findCopiesWith(document, field)]));
            askAboutCopies(copyIds.size, {
                title: `Remove ${oldFields.length === 1 ? oldKey : `${oldFields.length} fields`}`,
                variant: "destructive",
                start,
                edit: (current) => oldFields.reduce(removeCopyFields, current),
            });
            return;
        }
        if (isSameField(oldField, newField)) {
            return;
        }
        const newKey = newField.keys[newField.keys.length - 1];
        const oldObject = { ...oldField, keys: oldField.keys.slice(0, -1) };
        const newObject = { ...newField, keys: newField.keys.slice(0, -1) };
        if (!isSameField(oldObject, newObject)) {
            askAboutCopies(findMovableCopies(document, oldField, newField).size, {
                title: `Move ${oldKey} to ${newObject.keys.at(-1) ?? "the top level"}`,
                variant: "primary",
                start,
                edit: (current) => moveCopyFields(current, oldField, newField),
            });
            return;
        }
        askAboutCopies(findRenamableCopies(document, oldField, newKey).size, {
            title: `Rename ${oldKey} to ${newKey}`,
            variant: "primary",
            start,
            edit: (current) => renameCopyFields(current, oldField, newKey),
        });
    }

    // field of the template on screen, not one of a copy inside it
    function findPageField(someDocument: JastriDocument, valueId: number): TemplateField | undefined {
        const { templates: someTemplates } = someDocument.schema;
        const shown = someTemplates.find(({ key }) => key === templateKey);
        if (shown === undefined) {
            return undefined;
        }
        const field = findTemplateField(buildTemplatePage(someDocument, shown), valueId, shown.key);
        const isOwn = field !== undefined && findDefaultValue(someTemplates, field)?.id === valueId;
        return isOwn ? field : undefined;
    }

    function askAboutCopies(copyCount: number, { title, variant, start, edit }: CopiesChange): void {
        if (copyCount === 0) {
            return;
        }
        const changed = document;
        question = {
            title: buildCopiesQuestion(title, copyCount),
            choices: [
                { label: "Only the template", answer: "template", variant: "secondary" },
                { label: "Every copy", answer: "copies", variant },
            ],
            onAnswer: (answer) => {
                question = null;
                if (document === changed && answer !== "template") {
                    // the same visit, so one undo takes back both
                    onEdit(answer === "copies" ? edit : () => start.document, start.visit);
                }
                void focusFirst(`row-${selectedId}`, `add-${content.root.id}`);
            },
        };
    }

    function editCopies(valueId: number): void {
        const field = findTemplateField(content, valueId, templateKey ?? undefined);
        copiesView = field === undefined ? null : { field, isFiltered: false };
    }

    function closeMatches(): void {
        isFindingMatches = false;
        void focusFirst("template-matches");
    }

    function attachMatches(edit: Edit, count: number): void {
        onEdit(edit);
        closeMatches();
        toast(`Attached ${count} to ${template?.name}.`); // nothing on the page shows it
    }

    function closeCopies(): void {
        copiesView = null;
        void focusFirst(`row-${selectedId}`);
    }
</script>

{#snippet pinnedHeading(isOverRows: boolean)}
    <PinnedHeading
        root={content.root}
        {openIds}
        {page}
        {isOverRows}
        findLabel={(containerId, valueId) => form?.findLabel(containerId, valueId)}
    />
{/snippet}

{#snippet rows()}
    <div class={["relative flex flex-1 flex-col", json === undefined ? "min-w-105" : "min-w-58.5"]}>
        <div class="flex min-h-0 flex-1 flex-col">
            <div class={["flex shrink-0 items-center gap-1.5 pr-1.5 pl-3", template === undefined ? "h-8" : "h-11"]}>
                <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
                <div class="min-w-0 flex-1" onclick={showDraftMessage}>
                    <div inert={hasDraft} class={["transition-opacity", hasDraft && "opacity-50 delay-800"]}>
                        {#if template === undefined}
                            {@render pinnedHeading(false)}
                        {:else}
                            {#key template.key}
                                <TemplateHeader
                                    {fileName}
                                    {template}
                                    otherTemplates={templates.filter((other) => other !== template)}
                                    onBack={() => onShowTemplate(null)}
                                    onRename={(name, visit) =>
                                        editContent((page) => renameTemplate(page, template.key, name), visit)}
                                    onFindMatches={findMatches}
                                    onDelete={() => onEdit((current) => deleteTemplate(current, template.key))}
                                />
                            {/key}
                        {/if}
                    </div>
                </div>
                <CollapseButtons
                    panel="form"
                    onCollapseAll={() => void collapseAll()}
                    onExpandAll={() => void expandAll()}
                />
                {#if template !== undefined}
                    <!-- at the far right, where a close button is looked for -->
                    <Button
                        variant="ghost"
                        class="text-muted-foreground size-7 shrink-0 p-0"
                        data-tooltip={`Back to ${fileName}`}
                        aria-label="Close template"
                        disabled={hasDraft}
                        onclick={() => onShowTemplate(null)}
                    >
                        <XIcon />
                    </Button>
                {/if}
            </div>
            <!-- a row that is scrolled to keeps a small gap, and stays clear of the pinned heading of a template -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <main
                bind:this={page}
                class={["min-h-0 flex-1 overflow-auto", template === undefined ? "scroll-pt-1" : "scroll-pt-10"]}
                onscroll={(event) => onScroll(event.currentTarget.scrollTop)}
                onclick={showDraftMessage}
            >
                {#if template !== undefined}
                    <!-- takes no room, so the rows stay where they are -->
                    <div inert={hasDraft} class="sticky top-0 z-1 h-0">
                        {@render pinnedHeading(true)}
                    </div>
                {/if}
                <div inert={hasDraft} class={["transition-opacity", hasDraft && "opacity-50 delay-800"]}>
                    {#if searchQuery !== null}
                        <!-- lets the first rows scroll clear of the search bar, as in VS Code -->
                        <div style:height={`${searchSpacePixels}px`}></div>
                    {/if}
                    <Form
                        bind:this={form}
                        root={content.root}
                        schema={content.schema}
                        {page}
                        indentation={document.indentation}
                        {template}
                        {openIds}
                        {selectedId}
                        {selectedRows}
                        {problemMarks}
                        {searchQuery}
                        {onSelect}
                        onSelectRows={selectRows}
                        onEdit={editContent}
                        onExtendTemplate={extendTemplate}
                        onEditCopies={editCopies}
                        onOpenSettings={(id) => void openSettings(id)}
                        onOpenTemplate={onShowTemplate}
                        onFieldsSettled={settleFields}
                        {onReadClipboard}
                        {systemAccess}
                    />
                </div>
            </main>
        </div>
        {#if searchQuery !== null}
            <!-- floats, so the rows stay where they are. Below the header, beside the scroll bar -->
            <!-- in a narrow form it runs over the JSON. The rows left of it still take the pointer -->
            <div
                class={[
                    "pointer-events-none absolute right-5 left-5 z-10 flex justify-end-safe",
                    template === undefined ? "top-10" : "top-14",
                ]}
            >
                <div bind:this={searchBar} class="pointer-events-auto">
                    <SearchBar
                        query={searchQuery}
                        resultCount={searchResults.length}
                        resultNumber={resultIndex === -1 ? null : resultIndex + 1}
                        {onSearch}
                        onMove={(direction) => void goToResult(direction)}
                        onClose={closeSearch}
                        {replaceText}
                        {replaceProblem}
                        {hasLockedKeys}
                        {onToggleReplace}
                        {onReplaceTextChange}
                        onReplace={() => void replaceSelected()}
                        onReplaceAll={replaceAll}
                    />
                </div>
            </div>
        {/if}
    </div>
{/snippet}

<!-- cells of the grid in App.svelte, below the tabs and beside both -->
<div class="gap-frame row-start-2 flex min-w-0 flex-col">
    <!-- the tab bar is the top of this box -->
    <div class="bg-background rounded-b-panel flex min-h-0 flex-1 flex-col overflow-hidden border border-t-0">
        {@render notices()}
        <div class="flex min-h-0 flex-1">
            {#if isFormShown}
                {@render rows()}
            {/if}
            {@render json?.()}
        </div>
    </div>
    {#if problemsHeight !== null}
        <ProblemsPanel
            {problemList}
            height={problemsHeight}
            onResize={onResizeProblems}
            onChoose={(problem) => void goToProblem(problem)}
            onLeave={() => void focusFirst(`row-${selectedId}`, `add-${content.root.id}`)}
        />
    {/if}
</div>
{#if panelWidth !== null}
    <SidePanel
        {content}
        {template}
        {selectedIds}
        countLabel={selectedRows?.countLabel}
        isDisabled={hasDraft}
        repeatMessages={problemMarks.repeatMessages}
        {systemAccess}
        width={panelWidth}
        onEdit={editContent}
        onLeaveValues={leaveOutBlanks}
        onLeaveName={(valueId) => settleFields([valueId])}
        onChangeIdentifierStyles={restyleIdentifiers}
        onChangePathStyle={restylePaths}
        onLeave={() => void focusFirst(`row-${selectedId}`, `value-${content.root.id}`)}
        onResize={onResizePanel}
    />
{/if}

<QuestionDialog {question} />
{#if isFindingMatches && template !== undefined}
    <MatchesDialog {fileName} {document} {template} onAttach={attachMatches} onClose={closeMatches} />
{/if}
{#if copiesView !== null && copiesTemplate !== undefined && copiesDefault !== undefined}
    <CopiesDialog
        root={document.root}
        schema={document.schema}
        template={copiesTemplate}
        field={copiesView.field}
        defaultValue={copiesDefault}
        isFilteredFirst={copiesView.isFiltered}
        onPickField={(field) => (copiesView = { field, isFiltered: false })}
        {onEdit}
        {onUndo}
        {systemAccess}
        onClose={closeCopies}
    />
{/if}
