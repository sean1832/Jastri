<script lang="ts" module>
    /** Why nothing may be replaced: a template is on screen, or the search takes in locked keys or the whole text. */
    export type ReplaceProblem = "draft" | "template" | "lockedKeys" | "lockedText";
</script>

<script lang="ts">
    import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
    import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import CaseSensitiveIcon from "@lucide/svelte/icons/case-sensitive";
    import WholeWordIcon from "@lucide/svelte/icons/whole-word";
    import XIcon from "@lucide/svelte/icons/x";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import Select from "../controls/Select.svelte";
    import { IS_MAC } from "../controls/shortcut-key";
    import type { SearchDirection, SearchQuery, SearchScope } from "../document/search";
    import ReplaceRow from "./ReplaceRow.svelte";

    // as in VS Code
    const TOGGLE_KEYS = IS_MAC ? "Cmd+Alt" : "Alt"; // held for the letters of the toggles
    const REPLACE_ALL_KEYS = IS_MAC ? "Cmd+Enter" : "Ctrl+Alt+Enter";

    // `text` is the short form on the button
    const SCOPES: readonly { value: SearchScope; label: string; text: string }[] = [
        { value: "all", label: "Keys and values", text: "All" },
        { value: "keys", label: "Keys", text: "Keys" },
        { value: "values", label: "Values", text: "Values" },
    ];

    interface Props {
        query: SearchQuery;
        /** Whether the search can be limited to keys or values. The JSON as text has no such parts. */
        hasScopes?: boolean;
        resultCount: number;
        /** Number of the selected result, from 1. Null when the selected row is no result. */
        resultNumber: number | null;
        onSearch: (query: SearchQuery) => void;
        /** Go to another result. */
        onMove: (direction: SearchDirection) => void;
        onClose: () => void;
        /** Text to put in. Null while the row to replace is closed. */
        replaceText: string | null;
        /** Null when results may be replaced. */
        replaceProblem: ReplaceProblem | null;
        /** Whether the keys are locked, so that only values may be replaced. */
        hasLockedKeys?: boolean;
        onToggleReplace: () => void;
        onReplaceTextChange: (text: string) => void;
        /** Replace in the selected result. */
        onReplace: () => void;
        onReplaceAll: () => void;
    }

    let {
        query,
        hasScopes = true,
        resultCount,
        resultNumber,
        onSearch,
        onMove,
        onClose,
        replaceText,
        replaceProblem,
        hasLockedKeys = false,
        onToggleReplace,
        onReplaceTextChange,
        onReplace,
        onReplaceAll,
    }: Props = $props();

    let replaceRow = $state<ReplaceRow>();

    // red marks the scopes that keep the replace from running
    const scopes = $derived(
        SCOPES.map((scope) => ({
            ...scope,
            hasProblem: replaceText !== null && hasLockedKeys && scope.value !== "values",
        })),
    );
    const pickedScope = $derived(scopes.find(({ value }) => value === query.scope));
    const scopeColor = $derived(pickedScope?.hasProblem ? "text-destructive" : "text-muted-foreground");

    const summary = $derived.by(() => {
        if (resultCount === 0) {
            return "No results";
        }
        if (resultNumber !== null) {
            return `${resultNumber} of ${resultCount}`;
        }
        return resultCount === 1 ? "1 result" : `${resultCount} results`;
    });

    // Enter then goes to a result, instead of pressing the same button again
    function changeOptions(options: Partial<SearchQuery>): void {
        onSearch({ ...query, ...options });
        document.getElementById("search-text")?.focus();
    }

    // the link is gone after the click, and the user came to replace
    function searchInValues(): void {
        onSearch({ ...query, scope: "values" });
        document.getElementById("replace-text")?.focus();
    }

    function toggleCase(): void {
        changeOptions({ isCaseSensitive: !query.isCaseSensitive });
    }

    function toggleWholeWord(): void {
        changeOptions({ isWholeWord: !query.isWholeWord });
    }

    function pickScope(value: string): void {
        const picked = SCOPES.find((scope) => scope.value === value);
        if (picked !== undefined) {
            changeOptions({ scope: picked.value });
        }
    }

    function runKey(event: KeyboardEvent): void {
        // Escape in the open drop-down list closes that list only
        const isInList =
            event.target instanceof Element &&
            event.target.closest("[aria-haspopup=listbox][aria-expanded=true], [role=listbox]");
        if (event.isComposing || isInList) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            onClose();
            return;
        }
        const isAllHeld = IS_MAC ? event.metaKey : event.ctrlKey && event.altKey;
        if (event.key === "Enter" && isAllHeld) {
            event.preventDefault();
            replaceRow?.replaceAll();
            return;
        }
        const isHeld = event.altKey && !event.ctrlKey && !event.shiftKey && event.metaKey === IS_MAC;
        if (!isHeld) {
            return;
        }
        const key = event.key.toLowerCase(); // uppercase with Caps Lock
        // Option+C types a c with a cedilla, and Option+W a sum sign
        if (key === "c" || (IS_MAC && key === "\u00e7")) {
            event.preventDefault();
            toggleCase();
            return;
        }
        if (key === "w" || (IS_MAC && key === "\u2211")) {
            event.preventDefault();
            toggleWholeWord();
        }
    }

    function runTextKey(event: KeyboardEvent): void {
        const isHeld = event.ctrlKey || event.metaKey || event.altKey;
        const isUndoKey = ["z", "y"].includes(event.key.toLowerCase());
        if (isHeld && isUndoKey) {
            event.stopPropagation(); // undo of the box, not of the file
            return;
        }
        if (event.key === "Enter" && !isHeld && !event.isComposing) {
            event.preventDefault();
            onMove(event.shiftKey ? "previous" : "next");
        }
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    role="search"
    class="bg-popover text-popover-foreground grid w-116 max-w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-0.5 rounded-lg border p-1 shadow-lg"
    onkeydown={runKey}
>
    <Button
        variant="ghost"
        class="h-full px-0.5 aria-expanded:row-span-2"
        aria-label="Toggle replace"
        aria-expanded={replaceText !== null}
        data-tooltip="Toggle replace"
        onclick={onToggleReplace}
    >
        {#if replaceText === null}
            <ChevronRightIcon />
        {:else}
            <ChevronDownIcon />
        {/if}
    </Button>
    <Input
        id="search-text"
        aria-label="Search"
        placeholder="Search"
        autocomplete="off"
        spellcheck="false"
        value={query.text}
        oninput={(event) => onSearch({ ...query, text: event.currentTarget.value })}
        onkeydown={runTextKey}
    >
        {#snippet controls()}
            <!-- before the toggles, which then stay in place when its text gets longer -->
            {#if hasScopes}
                <Select
                    label="Search in"
                    text={pickedScope?.text ?? ""}
                    value={query.scope}
                    groups={[scopes]}
                    class={`h-5.5 shrink-0 ${scopeColor}`}
                    onSelect={pickScope}
                />
            {/if}
            <Button
                variant="ghost"
                class="aria-pressed:bg-accent aria-pressed:text-accent-foreground h-5.5 px-1"
                aria-label="Match case"
                aria-pressed={query.isCaseSensitive}
                data-tooltip="Match case"
                data-tooltip-keys={`${TOGGLE_KEYS}+C`}
                onclick={toggleCase}
            >
                <CaseSensitiveIcon />
            </Button>
            <Button
                variant="ghost"
                class="aria-pressed:bg-accent aria-pressed:text-accent-foreground h-5.5 px-1"
                aria-label="Match whole word"
                aria-pressed={query.isWholeWord}
                data-tooltip="Match whole word"
                data-tooltip-keys={`${TOGGLE_KEYS}+W`}
                onclick={toggleWholeWord}
            >
                <WholeWordIcon />
            </Button>
        {/snippet}
    </Input>
    <div class="flex items-center gap-0.5">
        <p
            role="status"
            class={[
                "min-w-20 flex-1 px-1.5 text-xs whitespace-nowrap tabular-nums",
                query.text !== "" && resultCount === 0 ? "text-destructive" : "text-muted-foreground",
            ]}
        >
            {summary}
        </p>
        <Button
            variant="ghost"
            class="px-1"
            aria-label="Previous result"
            data-tooltip="Previous result"
            data-tooltip-keys="Shift+Enter"
            disabled={resultCount === 0}
            onclick={() => onMove("previous")}
        >
            <ArrowUpIcon />
        </Button>
        <Button
            variant="ghost"
            class="px-1"
            aria-label="Next result"
            data-tooltip="Next result"
            data-tooltip-keys="Enter"
            disabled={resultCount === 0}
            onclick={() => onMove("next")}
        >
            <ArrowDownIcon />
        </Button>
        <Button
            variant="ghost"
            class="px-1"
            aria-label="Close search"
            data-tooltip="Close"
            data-tooltip-keys="Escape"
            onclick={onClose}
        >
            <XIcon />
        </Button>
    </div>
    {#if replaceText !== null}
        <!-- under the search box and its buttons, beside the arrow that spans both rows -->
        <ReplaceRow
            bind:this={replaceRow}
            text={replaceText}
            isDisabled={resultCount === 0 || replaceProblem !== null}
            allKeys={REPLACE_ALL_KEYS}
            reasonId={replaceProblem === null ? undefined : "replace-problem"}
            onType={onReplaceTextChange}
            {onReplace}
            {onReplaceAll}
        />
        {#if replaceProblem !== null}
            <p
                id="replace-problem"
                class="text-destructive col-span-2 col-start-2 h-5 truncate px-1.75 text-xs leading-5"
            >
                {#if replaceProblem === "lockedKeys"}
                    Keys are locked.
                    <button
                        type="button"
                        class="text-link cursor-pointer rounded-sm hover:underline"
                        onclick={searchInValues}
                    >
                        Search in values
                    </button>
                    to replace.
                {:else if replaceProblem === "lockedText"}
                    Unlock the structure to replace.
                {:else if replaceProblem === "draft"}
                    Fix the JSON to replace.
                {:else}
                    Replace works in the data, not in a template.
                {/if}
            </p>
        {/if}
    {/if}
</div>
