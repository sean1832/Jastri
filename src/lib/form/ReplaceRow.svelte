<script lang="ts">
    import Button from "../controls/Button.svelte";
    import Input from "../controls/Input.svelte";
    import ReplaceAllIcon from "../icons/replace-all.svelte";
    import ReplaceIcon from "../icons/replace.svelte";

    interface Props {
        /** Text to put in. */
        text: string;
        /** Whether there is nothing to replace, or nothing that may be replaced. */
        isDisabled: boolean;
        /** Keys of "Replace all", for its tooltip. */
        allKeys: string;
        /** Id of the text that says why nothing may be replaced. Undefined without one. */
        reasonId?: string;
        onType: (text: string) => void;
        /** Replace in the selected result. */
        onReplace: () => void;
        onReplaceAll: () => void;
    }

    let { text, isDisabled, allKeys, reasonId, onType, onReplace, onReplaceAll }: Props = $props();

    let hasTyped = false; // since the last replace

    /** Replace in every result. Does nothing while the buttons are off. */
    export function replaceAll(): void {
        run(onReplaceAll);
    }

    // the focus goes to the box, as a button that is turned off would lose it
    function run(replace: () => void): void {
        if (isDisabled) {
            return;
        }
        hasTyped = false;
        document.getElementById("replace-text")?.focus();
        replace();
    }

    function type(newText: string): void {
        hasTyped = true;
        onType(newText);
    }

    function runKey(event: KeyboardEvent): void {
        const isHeld = event.ctrlKey || event.metaKey || event.altKey;
        const isUndoKey = ["z", "y"].includes(event.key.toLowerCase());
        if (isHeld && isUndoKey && hasTyped) {
            event.stopPropagation(); // undo of the box. Right after a replace, it is the one of the file
            return;
        }
        if (event.key === "Enter" && !isHeld && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            run(onReplace);
        }
    }
</script>

<Input
    id="replace-text"
    aria-label="Replace with"
    aria-describedby={reasonId}
    placeholder="Replace with"
    autocomplete="off"
    spellcheck="false"
    value={text}
    oninput={(event) => type(event.currentTarget.value)}
    onkeydown={runKey}
/>
<div class="flex items-center gap-0.5 pl-0.5">
    <Button
        variant="ghost"
        class="px-1"
        aria-label="Replace"
        data-tooltip="Replace"
        data-tooltip-keys="Enter"
        disabled={isDisabled}
        onclick={() => run(onReplace)}
    >
        <ReplaceIcon />
    </Button>
    <Button
        variant="ghost"
        class="px-1"
        aria-label="Replace all"
        data-tooltip="Replace all"
        data-tooltip-keys={allKeys}
        disabled={isDisabled}
        onclick={replaceAll}
    >
        <ReplaceAllIcon />
    </Button>
</div>
