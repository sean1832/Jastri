<script lang="ts">
    import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
    import { Dialog } from "bits-ui";
    import { onDestroy } from "svelte";
    import { SvelteMap } from "svelte/reactivity";
    import Button from "../controls/Button.svelte";
    import Checkbox from "../controls/Checkbox.svelte";
    import type { JastriDocument } from "../document/document";
    import type { Edit } from "../document/edits";
    import type { Template } from "../document/template";
    import { attachMatches, findTemplateMatches } from "../document/template-search";
    import type { TemplateMatch } from "../document/template-search";
    import { findCopyNames } from "./copy-names";
    import { focusFirst } from "./focus";
    import { buildMatchNote } from "./match-note";

    interface Props {
        /** Name of the file. */
        fileName: string;
        document: JastriDocument;
        /** Template to look for. */
        template: Template;
        /** Receives the edit that attaches the ticked matches, and the number of values in them. */
        onAttach: (edit: Edit, count: number) => void;
        onClose: () => void;
    }

    const ROWS_STEP = 200; // more at once makes the page slow
    const SLICE_MILLISECONDS = 50; // work between two looks at the mouse and keyboard

    let { fileName, document, template, onAttach, onClose }: Props = $props();

    const changedTicks = new SvelteMap<number, boolean>(); // by match, for those the user clicked
    let shownCount = $state(ROWS_STEP);
    let attachedCount = $state<number | null>(null); // null while nothing runs long enough to show
    let isClosed = false;

    const matches = $derived(findTemplateMatches(document, template));
    const names = $derived(findCopyNames(document.root, new Set(matches.map(({ id }) => id))));
    const tickedMatches = $derived(matches.filter(isTicked));
    const valueCount = $derived(tickedMatches.reduce((sum, { count }) => sum + count, 0));

    onDestroy(() => {
        isClosed = true; // stops the work
    });

    // a match that lacks fields may be something else, the user decides
    function isTicked({ id, missingNames }: TemplateMatch): boolean {
        return changedTicks.get(id) ?? missingNames.length === 0;
    }

    function tickAll(isOn: boolean): void {
        for (const { id } of matches) {
            changedTicks.set(id, isOn);
        }
    }

    // in slices, so the window never freezes
    async function attach(): Promise<void> {
        const start = document;
        const count = valueCount;
        const steps = attachMatches(start, template, new Set(tickedMatches.map(({ id }) => id)));
        let sliceEnd = performance.now() + SLICE_MILLISECONDS;
        let step = steps.next();
        while (step.done !== true) {
            if (performance.now() > sliceEnd) {
                if (attachedCount === null) {
                    void focusFirst("matches-cancel"); // the button that has it turns off
                }
                attachedCount = step.value;
                await new Promise((resolve) => setTimeout(resolve));
                if (isClosed || document !== start) {
                    attachedCount = null; // the menu bar can undo meanwhile, the result would be out of date
                    return;
                }
                sliceEnd = performance.now() + SLICE_MILLISECONDS;
            }
            step = steps.next();
        }
        const attached = step.value;
        onAttach(() => attached, count);
    }

    function keepForTitleBar(event: PointerEvent): void {
        const isOnOverlay = event.target instanceof Element && event.target.matches("[data-dialog-overlay]");
        if (!isOnOverlay) {
            event.preventDefault(); // moving the window must not close the list
        }
    }
</script>

<Dialog.Root open onOpenChange={(isStillOpen) => !isStillOpen && onClose()}>
    <Dialog.Portal>
        <Dialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-20 bg-black/30" />
        <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={keepForTitleBar}
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-20 flex max-h-[min(640px,calc(100vh-96px))] w-160 max-w-[calc(100vw-32px)] -translate-1/2 flex-col gap-3 rounded-lg border p-5 shadow-lg outline-none"
        >
            <Dialog.Title class="text-base font-semibold wrap-anywhere">Attach to {template.name}</Dialog.Title>
            {#if matches.length === 0}
                <p class="text-muted-foreground">Nothing else in {fileName} matches.</p>
                <div class="flex justify-end">
                    <Button onclick={onClose}>Close</Button>
                </div>
            {:else}
                <label
                    class="flex cursor-pointer items-center gap-2.5 border-b pb-3 inert:opacity-50"
                    inert={attachedCount !== null}
                >
                    <Checkbox
                        checked={tickedMatches.length === matches.length}
                        indeterminate={tickedMatches.length > 0 && tickedMatches.length < matches.length}
                        onchange={(event) => tickAll(event.currentTarget.checked)}
                    />
                    All matches
                </label>
                <ul
                    class="-mx-2 min-h-0 flex-1 overflow-auto inert:opacity-50"
                    aria-label="Matches"
                    inert={attachedCount !== null}
                >
                    {#each matches.slice(0, shownCount) as match (match.id)}
                        <li>
                            <label
                                class="hover:bg-accent flex min-h-8 cursor-pointer items-center gap-2.5 rounded-sm px-2"
                            >
                                <Checkbox
                                    checked={isTicked(match)}
                                    onchange={(event) => changedTicks.set(match.id, event.currentTarget.checked)}
                                />
                                <span class="max-w-60 truncate font-semibold">
                                    {names.get(match.id)?.label ?? fileName}
                                </span>
                                <span
                                    class="text-muted-foreground min-w-6 flex-1 truncate"
                                    data-tooltip={names.get(match.id)?.location}
                                >
                                    {names.get(match.id)?.location}
                                </span>
                                <span
                                    class="text-muted-foreground max-w-60 truncate"
                                    data-tooltip={buildMatchNote(match)}
                                >
                                    {buildMatchNote(match)}
                                </span>
                            </label>
                        </li>
                    {/each}
                    {#if matches.length > shownCount}
                        <li>
                            <button
                                type="button"
                                class="text-link hover:bg-accent h-8 w-full cursor-pointer rounded-sm px-2 text-left"
                                onclick={() => (shownCount += ROWS_STEP)}
                            >
                                Show more ({matches.length - shownCount} left)
                            </button>
                        </li>
                    {/if}
                </ul>
                <div class="flex items-center justify-end gap-2">
                    {#if attachedCount !== null}
                        <p class="text-muted-foreground mr-auto flex items-center gap-2">
                            <LoaderCircleIcon class="size-4 animate-spin" aria-hidden="true" />
                            Attaching {attachedCount} of {valueCount}...
                        </p>
                    {/if}
                    <Button id="matches-cancel" onclick={onClose}>Cancel</Button>
                    <Button
                        variant="primary"
                        disabled={valueCount === 0 || attachedCount !== null}
                        onclick={() => void attach()}
                    >
                        {valueCount === 0 ? "Attach" : `Attach ${valueCount}`}
                    </Button>
                </div>
            {/if}
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
