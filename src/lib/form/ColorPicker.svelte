<script lang="ts" module>
    type Mode = "rgb" | "hsb";

    let mode = $state<Mode>("rgb"); // stays for the next color, until the app closes
</script>

<script lang="ts">
    import PipetteIcon from "@lucide/svelte/icons/pipette";
    import { untrack } from "svelte";
    import { toast } from "svelte-sonner";
    import Button from "../controls/Button.svelte";
    import Select from "../controls/Select.svelte";
    import { findColorNotation, fromChannels, readColor, toChannels, writeColor } from "../document/color-text";
    import type { Channels, Color } from "../document/color-text";
    import ColorNumberBox from "./ColorNumberBox.svelte";

    interface Props {
        /** Color as in the file. The picker follows it while it is a hex or RGB color. */
        text: string;
        /** Receives a color on every change, in the notation of the file. Hex without one. */
        onPick: (text: string) => void;
        /** Color that the user picks from the screen, null when they cancel. Undefined where there is no eyedropper. */
        onPickScreenColor?: () => Promise<string | null>;
    }

    const START: Color = { hue: 0, saturation: 1, brightness: 1, opacity: 1 }; // the hue bar then shows a change at once
    const MODES = [
        { value: "rgb", label: "RGB" },
        { value: "hsb", label: "HSB" }, // named as in Photoshop, also known as HSV
    ];
    const HANDLE_RADIUS_PIXELS = 6; // the center of a handle stays this far from the ends of its bar
    const KEY_STEP = 0.01;
    const KEY_STEP_WITH_SHIFT = 0.1;

    let { text, onPick, onPickScreenColor }: Props = $props();

    let area = $state<HTMLElement>();
    // a gray in the file has no hue, so the picked color is kept beside its text
    let pickedColor = $state.raw<{ color: Color; text: string } | null>(null);

    let isScreenInUse = false;

    let notation = untrack(() => findColorNotation(text));

    const color = $derived(pickedColor?.text === text ? pickedColor.color : (readColor(text) ?? START));
    const channels = $derived(toChannels(color));
    const opaqueText = $derived(`rgb(${channels.red} ${channels.green} ${channels.blue})`);

    /** Move the focus to the area of saturation and brightness. */
    export function focusArea(): void {
        area?.focus({ preventScroll: true });
    }

    function change(newParts: Partial<Color>): void {
        const newColor = { ...color, ...newParts };
        if (pickedColor?.text !== text) {
            notation = findColorNotation(text); // typed in the box since
        }
        const newText = writeColor(newColor, notation);
        pickedColor = { color: newColor, text: newText };
        if (newText !== text) {
            onPick(newText);
        }
    }

    function changeChannel(newChannel: Partial<Channels>): void {
        const { hue, saturation, brightness } = fromChannels({ ...channels, ...newChannel });
        change({ hue: saturation === 0 ? color.hue : hue, saturation, brightness }); // a gray keeps the hue
    }

    async function pickFromScreen(pickColor: () => Promise<string | null>): Promise<void> {
        if (isScreenInUse) {
            return; // one eyedropper at a time
        }
        isScreenInUse = true;
        try {
            const pickedText = await pickColor();
            const screenColor = pickedText === null ? null : readColor(pickedText);
            if (screenColor !== null && area) {
                changeChannel(toChannels(screenColor)); // a pixel has no opacity, so the one of the color stays
            }
        } catch {
            toast("Could not pick a colour from the screen.", { id: "eyedropper" });
        } finally {
            isScreenInUse = false;
        }
    }

    function startDrag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.button !== 0) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId); // goes on outside the area
        pickAt(event);
    }

    function drag(event: PointerEvent & { currentTarget: HTMLElement }): void {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            pickAt(event);
        }
    }

    function pickAt({ clientX, clientY, currentTarget }: PointerEvent & { currentTarget: HTMLElement }): void {
        const { left, top, width, height } = currentTarget.getBoundingClientRect();
        change({
            saturation: limitToShare((clientX - left) / width),
            brightness: limitToShare(1 - (clientY - top) / height),
        });
    }

    function runKey(event: KeyboardEvent): void {
        const step = event.shiftKey ? KEY_STEP_WITH_SHIFT : KEY_STEP;
        switch (event.key) {
            case "ArrowLeft":
                change({ saturation: limitToShare(color.saturation - step) });
                break;
            case "ArrowRight":
                change({ saturation: limitToShare(color.saturation + step) });
                break;
            case "ArrowDown":
                change({ brightness: limitToShare(color.brightness - step) });
                break;
            case "ArrowUp":
                change({ brightness: limitToShare(color.brightness + step) });
                break;
            default:
                return;
        }
        event.preventDefault();
    }

    // first and last color below the center of the handle at each end
    function buildGradient(colors: readonly string[]): string {
        const [first, ...others] = colors;
        const start = `${first} ${HANDLE_RADIUS_PIXELS}px`;
        const end = `calc(100% - ${HANDLE_RADIUS_PIXELS}px)`;
        return `linear-gradient(to right, ${start}, ${others.join(", ")} ${end})`;
    }

    function limitToShare(share: number): number {
        return Math.min(1, Math.max(0, share));
    }

    function toPercent(share: number): number {
        return Math.round(share * 100);
    }
</script>

{#snippet bar(
    name: string,
    max: number,
    value: number,
    valueText: string,
    colors: readonly string[],
    onChange: (value: number) => void,
)}
    <div class="bg-checkerboard rounded-full">
        <input
            type="range"
            aria-label={name}
            aria-valuetext={valueText}
            data-tooltip={name}
            min="0"
            {max}
            {value}
            class={[
                "block h-3 w-full cursor-pointer appearance-none rounded-full focus-visible:outline-offset-1",
                "[&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full",
                "[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#00000080]",
            ]}
            style:background-image={buildGradient(colors)}
            oninput={(event) => onChange(event.currentTarget.valueAsNumber)}
        />
    </div>
{/snippet}

<div class="grid gap-2.5">
    <!-- saturation from left to right, brightness from bottom to top -->
    <div
        bind:this={area}
        role="slider"
        tabindex="0"
        aria-label="Saturation and brightness"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={toPercent(color.saturation)}
        aria-valuetext={`Saturation ${toPercent(color.saturation)}%, brightness ${toPercent(color.brightness)}%`}
        class="relative h-32 cursor-crosshair touch-none rounded-sm focus-visible:outline-offset-1"
        style:background={`linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${color.hue} 100% 50%)`}
        onpointerdown={startDrag}
        onpointermove={drag}
        onkeydown={runKey}
    >
        <div
            class="pointer-events-none absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#00000080]"
            style:left={`${color.saturation * 100}%`}
            style:bottom={`${color.brightness * 100}%`}
            style:background-color={opaqueText}
        ></div>
    </div>
    {@render bar(
        "Hue",
        360,
        Math.round(color.hue),
        `${Math.round(color.hue)} degrees`,
        ["#f00", "#ff0", "#0f0", "#0ff", "#00f", "#f0f", "#f00"],
        (hue) => change({ hue }),
    )}
    {@render bar(
        "Opacity",
        100,
        toPercent(color.opacity),
        `${toPercent(color.opacity)}%`,
        ["transparent", opaqueText],
        (percent) => change({ opacity: percent / 100 }),
    )}
    <div class="grid gap-1.5">
        <div class="flex items-center justify-between">
            <Select
                label="Numbers"
                text={mode.toUpperCase()}
                value={mode}
                groups={[MODES]}
                class="-ml-1.5 w-fit"
                onSelect={(newMode) => (mode = newMode === "hsb" ? "hsb" : "rgb")}
            />
            {#if onPickScreenColor}
                <Button
                    variant="ghost"
                    class="text-muted-foreground size-6.5 p-0"
                    data-tooltip="Pick from the screen"
                    aria-label="Pick a colour from the screen"
                    onclick={() => void pickFromScreen(onPickScreenColor)}
                >
                    <PipetteIcon />
                </Button>
            {/if}
        </div>
        <div class="flex gap-1">
            {#if mode === "rgb"}
                <ColorNumberBox
                    label="Red"
                    mark="R"
                    value={channels.red}
                    max={255}
                    onChange={(red) => changeChannel({ red })}
                />
                <ColorNumberBox
                    label="Green"
                    mark="G"
                    value={channels.green}
                    max={255}
                    onChange={(green) => changeChannel({ green })}
                />
                <ColorNumberBox
                    label="Blue"
                    mark="B"
                    value={channels.blue}
                    max={255}
                    onChange={(blue) => changeChannel({ blue })}
                />
            {:else}
                <ColorNumberBox
                    label="Hue in degrees"
                    mark="H"
                    value={Math.round(color.hue)}
                    max={360}
                    onChange={(hue) => change({ hue })}
                />
                <ColorNumberBox
                    label="Saturation in percent"
                    mark="S %"
                    value={toPercent(color.saturation)}
                    max={100}
                    onChange={(percent) => change({ saturation: percent / 100 })}
                />
                <ColorNumberBox
                    label="Brightness in percent"
                    mark="B %"
                    value={toPercent(color.brightness)}
                    max={100}
                    onChange={(percent) => change({ brightness: percent / 100 })}
                />
            {/if}
            <ColorNumberBox
                label="Opacity in percent"
                mark="A %"
                value={toPercent(color.opacity)}
                max={100}
                onChange={(percent) => change({ opacity: percent / 100 })}
            />
        </div>
    </div>
</div>
