<script lang="ts">
    import XIcon from "@lucide/svelte/icons/x";
    import { Dialog } from "bits-ui";
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import Kbd from "../controls/Kbd.svelte";
    import { buildShortcutGroups, filterShortcutGroups } from "./shortcut-list";

    interface Props {
        onClose: () => void;
    }

    const GROUPS = buildShortcutGroups();

    let { onClose }: Props = $props();

    let filterText = $state("");

    const shownGroups = $derived(filterShortcutGroups(GROUPS, filterText));

    function runFilterKey(event: KeyboardEvent): void {
        const isUndoKey = ["z", "y"].includes(event.key.toLowerCase());
        if ((event.ctrlKey || event.metaKey) && isUndoKey) {
            event.stopPropagation(); // undo of the box, not of the file
        }
    }
</script>

<Dialog.Root open onOpenChange={(isStillOpen) => !isStillOpen && onClose()}>
    <Dialog.Portal>
        <Dialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-40 bg-black/30" />
        <!-- keeps its height while the list gets shorter, or the box would move while typing -->
        <Dialog.Content
            aria-describedby={undefined}
            data-blocks-shortcuts
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-50 flex h-[min(560px,calc(100vh-96px))] w-180 max-w-[calc(100vw-32px)] -translate-1/2 flex-col gap-3 rounded-lg border p-5 shadow-lg outline-none"
        >
            <div class="flex items-center justify-between">
                <Dialog.Title class="text-base font-semibold">Keyboard shortcuts</Dialog.Title>
                <Button
                    variant="ghost"
                    class="text-muted-foreground order-last -mr-1.5 w-6.5 p-0"
                    data-tooltip="Close"
                    data-tooltip-keys="Escape"
                    aria-label="Close"
                    tabindex={-1}
                    onclick={onClose}
                >
                    <XIcon />
                </Button>
            </div>
            <Input
                id="shortcut-filter"
                class="shrink-0"
                placeholder="Filter by action or keys"
                aria-label="Filter by action or keys"
                autocomplete="off"
                spellcheck="false"
                value={filterText}
                oninput={(event) => (filterText = event.currentTarget.value)}
                onkeydown={runFilterKey}
            />
            <!-- takes the focus, so the arrow keys can scroll it -->
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <div class="-mx-2 min-h-0 flex-1 overflow-y-auto px-2" tabindex="0" role="region" aria-label="Shortcuts">
                <div class="gap-8 sm:columns-2">
                    {#each shownGroups as { title, shortcuts } (title)}
                        <section class="mb-4 break-inside-avoid">
                            <h3 class="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                                {title}
                            </h3>
                            <dl>
                                {#each shortcuts as { label, keys } (label)}
                                    <!-- the highlight leads the eye to the keys, and reaches past the text on both sides -->
                                    <div
                                        class="hover:bg-accent -mx-2 flex min-h-6.5 items-center justify-between gap-3 rounded-sm px-2"
                                    >
                                        <dt>{label}</dt>
                                        <dd class="text-muted-foreground flex shrink-0 items-center gap-1.5">
                                            {#each keys as combination, i (combination)}
                                                {#if i > 0}
                                                    <!-- a word, as a sign such as a slash looks like one more key -->
                                                    <span class="text-xs">or</span>
                                                {/if}
                                                <Kbd keys={combination} />
                                            {/each}
                                        </dd>
                                    </div>
                                {/each}
                            </dl>
                        </section>
                    {/each}
                </div>
                {#if shownGroups.length === 0}
                    <p class="text-muted-foreground">No shortcut has these words.</p>
                {/if}
            </div>
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
