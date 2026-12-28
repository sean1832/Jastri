<script lang="ts">
    import Redo2Icon from "@lucide/svelte/icons/redo-2";
    import Undo2Icon from "@lucide/svelte/icons/undo-2";
    import Button from "../controls/Button.svelte";
    import Form from "../form/Form.svelte";
    import type { Edit } from "../document/edits";
    import { SHORTCUT_KEY } from "./file-shortcuts";
    import type { OpenFile } from "./open-file.svelte";
    import { startTimer } from "./profile";

    interface Props {
        file: OpenFile;
        /** Why the last file command did not work. Empty when there is nothing to report. */
        errorMessage: string;
        /** Go back to the start screen. */
        onLeave: () => void;
        onSave: (file: OpenFile) => void;
        onSaveAs: (file: OpenFile) => void;
        /** Take the content from disk. */
        onReload: (file: OpenFile) => void;
        /** Take the settings from the sidecar. */
        onReloadSidecar: (file: OpenFile) => void;
    }

    let { file, errorMessage, onLeave, onSave, onSaveAs, onReload, onReloadSidecar }: Props = $props();

    function runEdit(edit: Edit, visit?: number): void {
        const stop = import.meta.env.MODE !== "production" ? startTimer("edit document") : null;
        file.edit(edit(file.document), visit);
        stop?.();
    }
</script>

<svelte:window onfocus={() => void file.checkDisk()} />

<div class="flex h-full flex-col">
    <header class="bg-sidebar border-sidebar-border flex h-10 shrink-0 items-center gap-1.5 border-b px-2">
        <Button variant="ghost" class="px-1.5 text-sm font-semibold" title="Open another file" onclick={onLeave}>
            <span
                class="bg-primary text-primary-foreground grid size-4.5 place-items-center rounded-sm text-xs"
                aria-hidden="true"
            >
                J
            </span>
            Jastri
        </Button>

        <div class="flex min-w-0 flex-1 self-stretch">
            <!-- covers the bar line, joins the page below -->
            <h1
                class="border-sidebar-border bg-background text-accent-foreground -mb-px flex min-w-0 items-center gap-2 border-x px-3.5 shadow-[inset_0_1px_var(--color-primary)]"
                title={file.place?.path}
            >
                {#if file.isUnsaved}
                    <span
                        class="size-2 shrink-0 rounded-full bg-current"
                        role="img"
                        aria-label="Unsaved changes"
                        title="Unsaved changes"
                    ></span>
                {/if}
                <span class="truncate">{file.name}</span>
            </h1>
        </div>

        <Button
            variant="ghost"
            class="w-6.5 p-0"
            title={`Undo (${SHORTCUT_KEY}+Z)`}
            aria-label="Undo"
            disabled={!file.canUndo}
            onclick={() => file.undo()}
        >
            <Undo2Icon />
        </Button>
        <Button
            variant="ghost"
            class="w-6.5 p-0"
            title={`Redo (${SHORTCUT_KEY}+Y)`}
            aria-label="Redo"
            disabled={!file.canRedo}
            onclick={() => file.redo()}
        >
            <Redo2Icon />
        </Button>
        <Button variant="ghost" title={`Save as another file (${SHORTCUT_KEY}+Shift+S)`} onclick={() => onSaveAs(file)}>
            Save as...
        </Button>
        <Button
            variant="primary"
            title={`Save (${SHORTCUT_KEY}+S)`}
            disabled={!file.canSave}
            onclick={() => onSave(file)}
        >
            Save
        </Button>
    </header>

    {#if errorMessage !== ""}
        <p role="alert" class="border-destructive bg-destructive/10 border-b px-4 py-2 wrap-anywhere">
            {errorMessage}
        </p>
    {/if}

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

    <!-- reloading a changed data file takes the sidecar too -->
    {#if file.sidecarChange === "changed" && file.outsideChange !== "changed"}
        <div role="status" class="bg-muted flex items-center gap-3 border-b px-4 py-1.5">
            <p class="min-w-0 flex-1 wrap-anywhere">
                {file.sidecarName} holds other field types.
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
            Field types were not loaded. {file.sidecar.errorMessage}
        </p>
    {/if}

    <main class="flex-1 overflow-auto">
        <Form
            root={file.document.root}
            rootShape={file.document.rootShape}
            openIds={file.openIds}
            selectedId={file.selectedId}
            onSelect={(id) => (file.selectedId = id)}
            onEdit={runEdit}
        />
    </main>
</div>
