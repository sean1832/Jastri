<script lang="ts">
    import { onMount } from "svelte";
    import Button from "../controls/Button.svelte";
    import Form from "../form/Form.svelte";
    import type { Edit } from "../document/edits";
    import type { OpenFile } from "./open-file.svelte";
    import { startTimer } from "./profile";

    interface Props {
        file: OpenFile;
        /** Why another file was not opened. Empty when there is nothing to report. */
        errorMessage: string;
        /** Take the content from disk. */
        onReload: (file: OpenFile) => void;
        /** Take the settings from the sidecar. */
        onReloadSidecar: (file: OpenFile) => void;
    }

    let { file, errorMessage, onReload, onReloadSidecar }: Props = $props();

    let page: HTMLElement;

    // back in a tab, as the user left it
    onMount(() => {
        document.getElementById(`row-${file.selectedId}`)?.focus({ preventScroll: true });
        page.scrollTop = file.scrollTop;
        void file.checkDisk();
    });

    function runEdit(edit: Edit, visit?: number): void {
        const stop = import.meta.env.MODE !== "production" ? startTimer("edit document") : null;
        file.edit(edit(file.document), visit);
        stop?.();
    }
</script>

<svelte:window onfocus={() => void file.checkDisk()} />

<div class="flex h-full flex-col">
    <h1 class="sr-only">{file.name}</h1>

    {#each [errorMessage, file.errorMessage] as message, index (index)}
        {#if message !== ""}
            <p role="alert" class="border-destructive bg-destructive/10 border-b px-4 py-2 wrap-anywhere">
                {message}
            </p>
        {/if}
    {/each}

    {#if file.outsideChange === "changed"}
        <div role="status" class="bg-muted flex items-center gap-3 border-b px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                Another program changed {file.name}.
                {#if file.isUnsaved}
                    Reloading replaces your unsaved changes.
                {/if}
            </p>
            <Button onclick={() => onReload(file)}>Reload</Button>
        </div>
    {:else if file.outsideChange === "missing"}
        <p role="status" class="bg-muted border-b px-4 py-2 wrap-anywhere">
            {file.name} was moved or deleted. Save to put it back.
        </p>
    {/if}

    {#if file.resetKeys.length > 0}
        <div role="status" class="bg-muted flex items-center gap-3 border-b px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                Some settings in {file.resetKeys.map((key) => key || "the list").join(", ")} were reset because the file was
                changed outside Jastri.
            </p>
            <Button onclick={() => (file.resetKeys = [])}>Dismiss</Button>
        </div>
    {/if}

    <!-- reloading a changed data file takes the sidecar too -->
    {#if file.sidecarChange === "changed" && file.outsideChange !== "changed"}
        <div role="status" class="bg-muted flex items-center gap-3 border-b px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                {file.sidecarName} holds other field settings.
                {#if file.isSidecarUnsaved}
                    Reloading replaces your unsaved ones.
                {/if}
            </p>
            <Button onclick={() => onReloadSidecar(file)}>Reload</Button>
        </div>
    {:else if file.sidecarChange === "missing" && file.isSidecarUnsaved}
        <p role="status" class="bg-muted border-b px-4 py-2 wrap-anywhere">
            {file.sidecarName} was moved or deleted. Save to put it back.
        </p>
    {:else if file.sidecar.kind === "unreadable"}
        <p role="status" class="bg-muted border-b px-4 py-2 wrap-anywhere">
            Field settings were not loaded. {file.sidecar.errorMessage}
        </p>
    {/if}

    <main bind:this={page} class="flex-1 overflow-auto" onscroll={() => (file.scrollTop = page.scrollTop)}>
        <Form
            root={file.document.root}
            schema={file.document.schema}
            openIds={file.openIds}
            selectedId={file.selectedId}
            onSelect={(id) => (file.selectedId = id)}
            onEdit={runEdit}
        />
    </main>
</div>
