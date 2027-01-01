<script lang="ts">
    import PaletteIcon from "@lucide/svelte/icons/palette";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import { isColorStart, isColorText } from "../document/color-text";
    import ColorPicker from "./ColorPicker.svelte";
    import PickerBox from "./PickerBox.svelte";
    import TextBox from "./TextBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may hold something other than a color. */
        text: string;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        onInput: (text: string) => void;
        /** Color that the user picks from the screen, null when they cancel. Undefined where there is no eyedropper. */
        onPickScreenColor?: () => Promise<string | null>;
    }

    const SHORT_LENGTH_MAX = 26; // rgba(157, 148, 188, 0.125). A longer text needs the full width

    let { id, label, text, problem, onInput, onPickScreenColor }: Props = $props();

    let colorPicker = $state<ColorPicker>();
    let isInUse = $state(false);
    let isTextInUse = $state(false); // or the box would change while the last line break is deleted

    const isColor = $derived(isColorText(text));
    const isUnfinished = $derived(isInUse && text !== "" && isColorStart(text));
    const message = $derived(isUnfinished ? null : problem);
    const messageId = $derived(message === null ? undefined : `${id}-message`);

    function leaveText(event: FocusEvent): void {
        if (document.activeElement !== event.target) {
            isTextInUse = false; // still active when only the window lost the focus
        }
    }
</script>

<ValidationMessage id={`${id}-message`} text={message}>
    {#if isTextInUse || /[\r\n]/.test(text)}
        <div role="presentation" onfocusin={() => (isTextInUse = true)} onfocusout={leaveText}>
            <TextBox {id} {text} {messageId} {onInput} />
        </div>
    {:else}
        <PickerBox
            {id}
            {label}
            noun="colour"
            class={text.length <= SHORT_LENGTH_MAX ? "w-50 max-w-full" : undefined}
            {text}
            placeholder="#rrggbb"
            {messageId}
            {onInput}
            onUseChange={(isNowInUse) => (isInUse = isNowInUse)}
            pickerClass="w-50 p-2.5"
            onPickerFocus={() => colorPicker?.focusArea()}
        >
            {#snippet icon()}
                {#if isColor}
                    <span class="bg-checkerboard border-input size-4 overflow-hidden rounded-xs border">
                        <span class="block size-full" style:background-color={text}></span>
                    </span>
                {:else}
                    <PaletteIcon />
                {/if}
            {/snippet}
            {#snippet picker()}
                <!-- stays open, since a color takes more than one pick -->
                <ColorPicker bind:this={colorPicker} {text} onPick={onInput} {onPickScreenColor} />
            {/snippet}
        </PickerBox>
    {/if}
</ValidationMessage>
