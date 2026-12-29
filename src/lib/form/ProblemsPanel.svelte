<script lang="ts">
    import type { FoundProblem, ProblemList } from "../document/problems";
    import { buildProblemPath } from "./problem-path";

    interface Props {
        problemList: ProblemList;
        /** Receives the problem to go to. */
        onChoose: (problem: FoundProblem) => void;
        /** Give the focus back to the form. */
        onLeave: () => void;
    }

    const LINES_STEP = 200; // more at once makes the panel slow

    let { problemList, onChoose, onLeave }: Props = $props();

    let lineCount = $state(LINES_STEP);
    let lastIndex = $state(0); // line that had the focus last
    let list = $state<HTMLElement>();

    const problems = $derived(problemList.problems);
    const lines = $derived(
        problems.slice(0, lineCount).map((problem) => {
            return { problem, path: buildProblemPath(problemList.content, problem.containerIds) };
        }),
    );
    const tabIndex = $derived(Math.min(lastIndex, lines.length - 1)); // the one line that Tab reaches

    function runKey(event: KeyboardEvent): void {
        switch (event.key) {
            case "ArrowDown":
                focusLine(tabIndex + 1);
                break;
            case "ArrowUp":
                focusLine(tabIndex - 1);
                break;
            case "Escape":
                onLeave();
                break;
            default:
                return;
        }
        event.preventDefault(); // the arrows would scroll the list too
    }

    function focusLine(index: number): void {
        list?.querySelectorAll<HTMLElement>("[data-line]").item(index)?.focus();
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
    id="problems"
    aria-label="Problems"
    tabindex="-1"
    class="bg-sidebar text-sidebar-foreground border-sidebar-border flex h-48 max-h-1/2 shrink-0 flex-col border-t outline-none"
    onkeydown={runKey}
>
    <h2 class="text-muted-foreground px-4 pt-2 pb-1 text-xs">Problems</h2>
    {#if lines.length === 0}
        <p class="px-4 py-1">No problems.</p>
    {:else}
        <ul bind:this={list} class="min-h-0 flex-1 overflow-auto pb-2">
            {#each lines as { problem, path }, index (index)}
                <li>
                    <button
                        type="button"
                        id={`problem-${index}`}
                        class="hover:bg-accent focus:bg-muted flex w-full cursor-pointer gap-3 px-4 py-1 text-left"
                        tabindex={index === tabIndex ? 0 : -1}
                        data-line
                        onfocus={() => (lastIndex = index)}
                        onclick={() => onChoose(problem)}
                    >
                        <span class="min-w-0 wrap-anywhere">{problem.message}</span>
                        <span class="text-muted-foreground min-w-0 wrap-anywhere">{path}</span>
                    </button>
                </li>
            {/each}
            {#if problems.length > lines.length}
                <li>
                    <button
                        type="button"
                        class="text-link hover:bg-accent h-8 w-full cursor-pointer px-4 text-left"
                        onclick={() => (lineCount += LINES_STEP)}
                    >
                        Show more ({problems.length - lines.length} left)
                    </button>
                </li>
            {/if}
        </ul>
    {/if}
</section>
