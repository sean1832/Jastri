<script lang="ts">
    import CheckIcon from "@lucide/svelte/icons/check";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import { Dialog } from "bits-ui";
    import { onMount } from "svelte";
    import { version } from "../../../package.json";
    import Button from "../controls/Button.svelte";
    import { readSettingsFolder } from "../disk/system-info";
    import { openNewIssue, openProjectPage, openReleasesPage } from "../disk/web-page";
    import Logo from "../icons/logo.svelte";
    import { buildAboutText, buildIssueText, readAboutRows } from "./about";
    import type { AboutRow } from "./about";

    interface Props {
        onClose: () => void;
    }

    const LINK_LOOK = "text-link cursor-pointer rounded-xs hover:underline";

    let { onClose }: Props = $props();

    let rows = $state.raw<readonly AboutRow[]>([]);
    let settingsFolder = $state("");
    let isCopied = $state(false);
    let content = $state<HTMLElement | null>(null);

    onMount(async () => {
        rows = await readAboutRows();
        settingsFolder = await readSettingsFolder();
    });

    function focusWindow(event: Event): void {
        event.preventDefault();
        content?.focus();
    }

    async function copyRows(): Promise<void> {
        await navigator.clipboard.writeText(buildAboutText(rows));
        isCopied = true;
    }
</script>

<Dialog.Root open onOpenChange={(isStillOpen) => !isStillOpen && onClose()}>
    <Dialog.Portal>
        <Dialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-40 bg-black/30" />
        <!-- takes the focus itself, a stray Enter then opens nothing -->
        <Dialog.Content
            bind:ref={content}
            tabindex={-1}
            aria-describedby={undefined}
            data-blocks-shortcuts
            onOpenAutoFocus={focusWindow}
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-50 w-120 max-w-[calc(100vw-32px)] -translate-1/2 rounded-lg border p-5 shadow-lg outline-none"
        >
            <div class="flex gap-5">
                <Logo class="size-12 shrink-0" />
                <div class="grid min-w-0 flex-1 gap-4">
                    <div>
                        <Dialog.Title class="text-base font-semibold">Jastri {version}</Dialog.Title>
                        <p class="text-muted-foreground">Edit JSON files through a form.</p>
                    </div>
                    <!-- keeps its height while the system is read -->
                    <dl class="grid min-h-22 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1 select-text">
                        {#each rows as { label, value } (label)}
                            {#if label !== "Version"}
                                <dt class="text-muted-foreground">{label}</dt>
                                <dd class="wrap-anywhere">{value}</dd>
                            {/if}
                        {/each}
                        {#if settingsFolder !== ""}
                            <dt class="text-muted-foreground">Settings</dt>
                            <dd class="truncate" data-tooltip={settingsFolder}>{settingsFolder}</dd>
                        {/if}
                    </dl>
                    <div class="flex flex-wrap gap-x-5 gap-y-1">
                        <button type="button" class={LINK_LOOK} onclick={() => openNewIssue(buildIssueText(rows))}>
                            Report an issue
                        </button>
                        <button type="button" class={LINK_LOOK} onclick={openReleasesPage}>Releases</button>
                        <button type="button" class={LINK_LOOK} onclick={openProjectPage}>GitHub page</button>
                    </div>
                    <p class="text-muted-foreground text-xs">
                        Copyright (C) 2026 Zeke Zhang (sean1832)<br />
                        Free software under GPL-3.0-or-later, without any warranty.
                    </p>
                </div>
            </div>
            <div class="mt-5 flex justify-between">
                <Button
                    variant="ghost"
                    class="text-muted-foreground -ml-1.5 w-6.5 p-0"
                    data-tooltip={isCopied ? "Copied" : "Copy the version and the system"}
                    aria-label={isCopied ? "Copied" : "Copy the version and the system"}
                    onclick={copyRows}
                >
                    {#if isCopied}
                        <CheckIcon />
                    {:else}
                        <CopyIcon />
                    {/if}
                </Button>
                <Button variant="primary" onclick={onClose}>Close</Button>
            </div>
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
