<script lang="ts">
    import { Dialog } from "bits-ui";
    import Button from "../controls/Button.svelte";
    import Textarea from "../controls/Textarea.svelte";
    import { JsonError, readJson } from "../document/json";
    import { copyValue } from "../document/value";
    import type { JsonValue } from "../document/value";

    interface Props {
        isOpen: boolean;
        onClose: () => void;
        /** Runs once the dialog is closed, so it can move the focus. */
        onPaste: (value: JsonValue) => void;
        /** Runs once the dialog is closed without a value. */
        onCancel: () => void;
    }

    let { isOpen, onClose, onPaste, onCancel }: Props = $props();

    let text = $state("");
    let problem = $state("");
    let pasted: JsonValue | null = null;

    function update(typed: string): void {
        text = typed;
        problem = "";
    }

    function read(): void {
        try {
            pasted = copyValue(readJson(text).root); // takes the layout of this file
        } catch (error) {
            if (!(error instanceof JsonError)) {
                throw error;
            }
            problem = error.message; // names the line
            focusBox();
            return;
        }
        onClose();
    }

    function focusBox(): void {
        document.getElementById("pasted-json")?.focus();
    }

    // ready for Ctrl+V, the dialog would take the focus itself
    function start(event: Event): void {
        event.preventDefault();
        focusBox();
    }

    function finish(event: Event): void {
        event.preventDefault();
        const value = pasted;
        pasted = null;
        text = "";
        problem = "";
        if (value === null) {
            onCancel();
            return;
        }
        onPaste(value);
    }

    function keepForTitleBar(event: PointerEvent): void {
        const isOnOverlay = event.target instanceof Element && event.target.matches("[data-dialog-overlay]");
        if (!isOnOverlay) {
            event.preventDefault(); // moving the window must not lose the text
        }
    }

    function runKey(event: KeyboardEvent): void {
        if (!event.ctrlKey && !event.metaKey) {
            return;
        }
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
            event.stopPropagation(); // undo of the box, not of the file
        }
        if (key === "enter") {
            event.preventDefault();
            read();
        }
    }
</script>

<Dialog.Root bind:open={() => isOpen, (isNowOpen) => !isNowOpen && onClose()}>
    <Dialog.Portal>
        <Dialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-40 bg-black/30" />
        <Dialog.Content
            aria-describedby={undefined}
            onOpenAutoFocus={start}
            onCloseAutoFocus={finish}
            onInteractOutside={keepForTitleBar}
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-50 grid w-140 max-w-[calc(100vw-32px)] -translate-1/2 gap-3 rounded-lg border p-5 shadow-lg outline-none"
        >
            <Dialog.Title class="text-base font-semibold">Paste JSON</Dialog.Title>
            <Textarea
                id="pasted-json"
                class="min-h-40 font-mono text-xs"
                aria-label="JSON"
                aria-invalid={problem !== ""}
                aria-describedby={problem === "" ? undefined : "pasted-json-problem"}
                placeholder={'{ "name": "Blue Tee", "price": 39 }'}
                spellcheck="false"
                value={text}
                oninput={(event) => update(event.currentTarget.value)}
                onkeydown={runKey}
            />
            {#if problem !== ""}
                <p
                    id="pasted-json-problem"
                    role="alert"
                    class="border-destructive bg-destructive/10 rounded-sm border px-2 py-1 wrap-anywhere"
                >
                    {problem}
                </p>
            {/if}
            <div class="mt-2 flex justify-end gap-2">
                <Button onclick={onClose}>Cancel</Button>
                <Button variant="primary" title="Add (Ctrl+Enter)" onclick={read}>Add</Button>
            </div>
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
