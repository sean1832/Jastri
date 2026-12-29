<script lang="ts">
    import { Dialog } from "bits-ui";
    import Button from "../controls/Button.svelte";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import Textarea from "../controls/Textarea.svelte";
    import type { Clip } from "../document/clip";
    import { JsonError } from "../document/json";
    import { readClipboardText } from "./row-clipboard";
    import type { PasteRequest } from "./row-clipboard";

    interface Props {
        /** What to paste. The dialog is open while there is one. */
        request: PasteRequest | null;
        onClose: () => void;
    }

    let { request, onClose }: Props = $props();

    let text = $state("");
    let problem = $state("");
    let pasted: Clip | null = null;
    let openRequest: PasteRequest | null = null; // the closing dialog has none any more

    function update(typed: string): void {
        text = typed;
        problem = "";
    }

    function read(): void {
        try {
            pasted = readClipboardText(text);
        } catch (error) {
            if (!(error instanceof JsonError)) {
                throw error;
            }
            problem = error.message; // names the line
        }
    }

    function add(): void {
        read();
        if (pasted === null) {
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
        openRequest = request;
        text = request?.text ?? "";
        if (text !== "") {
            read(); // shows the problem
        }
        focusBox();
    }

    function finish(event: Event): void {
        event.preventDefault();
        const clip = pasted;
        const closedRequest = openRequest;
        pasted = null;
        openRequest = null;
        text = "";
        problem = "";
        if (clip === null) {
            closedRequest?.onCancel();
            return;
        }
        closedRequest?.onPaste(clip);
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
            add();
        }
    }
</script>

<Dialog.Root bind:open={() => request !== null, (isNowOpen) => !isNowOpen && onClose()}>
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
                <Button variant="primary" data-tooltip="Add" data-tooltip-keys={`${SHORTCUT_KEY}+Enter`} onclick={add}>
                    Add
                </Button>
            </div>
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
