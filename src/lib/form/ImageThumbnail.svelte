<script lang="ts">
    import Popover from "../controls/Popover.svelte";
    import { describeImage } from "./file-note";

    interface Props {
        id: string;
        /** Address of the image. */
        url: string;
        /** Name of the image file. */
        fileName: string;
        /** Size of the image file, in bytes. */
        sizeBytes: number;
        /** Runs when the file is no image that the web view can show. */
        onDamaged: () => void;
    }

    const DELAY_MILLISECONDS = 200; // the pointer often only passes on its way to another row

    let { id, url, fileName, sizeBytes, onDamaged }: Props = $props();

    let button = $state.raw<HTMLButtonElement>();
    let largeView = $state<"closed" | "pointed" | "pinned">("closed"); // a click pins it
    let widthPixels = $state(0);
    let heightPixels = $state(0);
    let timer: ReturnType<typeof setTimeout> | undefined;

    $effect(() => () => clearTimeout(timer));

    function startPointing(event: PointerEvent): void {
        if (event.pointerType === "touch" || largeView !== "closed") {
            return;
        }
        timer = setTimeout(() => (largeView = "pointed"), DELAY_MILLISECONDS);
    }

    function stopPointing(): void {
        clearTimeout(timer);
        if (largeView === "pointed") {
            largeView = "closed";
        }
    }

    function pin(): void {
        clearTimeout(timer);
        largeView = "pinned";
    }
</script>

<button
    bind:this={button}
    {id}
    type="button"
    class="bg-checkerboard ml-0.5 size-5.5 shrink-0 overflow-hidden rounded-xs"
    aria-label={`Show ${fileName} larger`}
    onpointerenter={startPointing}
    onpointerleave={stopPointing}
    onclick={pin}
>
    <img
        src={url}
        alt=""
        class="size-full object-cover"
        bind:naturalWidth={widthPixels}
        bind:naturalHeight={heightPixels}
        onerror={onDamaged}
    />
</button>

{#if largeView !== "closed" && button}
    <!-- lets the pointer through, and the focus stays where it is -->
    <Popover
        label={fileName}
        anchor={button}
        class="pointer-events-none"
        onOpenFocus={(event) => event.preventDefault()}
        onClose={() => (largeView = "closed")}
    >
        <img src={url} alt={`Preview of ${fileName}`} class="bg-checkerboard max-h-80 max-w-80 rounded-sm" />
        <p class="text-muted-foreground px-0.5 pt-1 text-xs">{describeImage(widthPixels, heightPixels, sizeBytes)}</p>
    </Popover>
{/if}
