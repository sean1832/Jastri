<script lang="ts">
    import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
    import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
    import CaseSensitiveIcon from "@lucide/svelte/icons/case-sensitive";
    import XIcon from "@lucide/svelte/icons/x";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import type { SearchDirection, SearchQuery } from "../document/search";

    interface Props {
        query: SearchQuery;
        resultCount: number;
        /** Number of the selected result, from 1. Null when the selected row is no result. */
        resultNumber: number | null;
        onSearch: (query: SearchQuery) => void;
        /** Go to another result. */
        onMove: (direction: SearchDirection) => void;
        onClose: () => void;
    }

    let { query, resultCount, resultNumber, onSearch, onMove, onClose }: Props = $props();

    const summary = $derived.by(() => {
        if (query.text === "") {
            return "";
        }
        if (resultCount === 0) {
            return "No results";
        }
        if (resultNumber !== null) {
            return `${resultNumber} of ${resultCount}`;
        }
        return resultCount === 1 ? "1 result" : `${resultCount} results`;
    });

    function runKey(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            onClose();
        }
    }

    function runTextKey(event: KeyboardEvent): void {
        const isUndoKey = ["z", "y"].includes(event.key.toLowerCase());
        if ((event.ctrlKey || event.metaKey) && isUndoKey) {
            event.stopPropagation(); // undo of the box, not of the file
            return;
        }
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            onMove(event.shiftKey ? "previous" : "next");
        }
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    role="search"
    class="bg-popover text-popover-foreground flex w-96 max-w-full items-center gap-0.5 rounded-lg border p-1 shadow-lg"
    onkeydown={runKey}
>
    <Input
        id="search-text"
        class="min-w-0 flex-1"
        aria-label="Search"
        placeholder="Search"
        autocomplete="off"
        spellcheck="false"
        value={query.text}
        oninput={(event) => onSearch({ ...query, text: event.currentTarget.value })}
        onkeydown={runTextKey}
    >
        {#snippet controls()}
            <Button
                variant="ghost"
                class="aria-pressed:bg-accent aria-pressed:text-accent-foreground h-5.5 px-1"
                aria-label="Match case"
                aria-pressed={query.isCaseSensitive}
                data-tooltip="Match case"
                onclick={() => onSearch({ ...query, isCaseSensitive: !query.isCaseSensitive })}
            >
                <CaseSensitiveIcon />
            </Button>
        {/snippet}
    </Input>
    <p
        role="status"
        class={[
            "min-w-20 px-1.5 text-xs whitespace-nowrap tabular-nums",
            summary === "No results" ? "text-destructive" : "text-muted-foreground",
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
