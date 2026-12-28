<script lang="ts">
    import CopyIcon from "@lucide/svelte/icons/copy";
    import MinusIcon from "@lucide/svelte/icons/minus";
    import SquareIcon from "@lucide/svelte/icons/square";
    import XIcon from "@lucide/svelte/icons/x";
    import { onMount } from "svelte";
    import { closeWindow, followMaximized, minimizeWindow, toggleMaximizedWindow } from "../disk/window-buttons";
    import { IS_MAC } from "./file-shortcuts";

    interface Props {
        /** Whether the start screen shows. */
        isStartShown: boolean;
        /** Show the start screen. */
        onShowStart: () => void;
    }

    const WINDOW_BUTTON_LOOK = "grid w-11.5 place-items-center hover:bg-accent [&_svg]:size-3.5 [&_svg]:stroke-[1.5]";

    let { isStartShown, onShowStart }: Props = $props();

    let isMaximized = $state(false);

    const maximizeLabel = $derived(isMaximized ? "Restore" : "Maximise");

    onMount(() => {
        const stopFollowing = followMaximized((isNowMaximized) => {
            isMaximized = isNowMaximized;
        });
        return () => {
            void stopFollowing();
        };
    });

    function keepFocus(event: MouseEvent): void {
        event.preventDefault(); // system buttons leave the focus in the box too
    }
</script>

<!-- macOS draws its own buttons over the left end -->
<header
    class="bg-sidebar border-sidebar-border h-title-bar flex shrink-0 border-b select-none data-[mac=true]:pl-19"
    data-mac={IS_MAC}
>
    <button
        type="button"
        class="hover:bg-accent grid w-9 cursor-pointer place-items-center"
        title="Start screen"
        aria-label="Start screen"
        aria-current={isStartShown ? "page" : undefined}
        onclick={onShowStart}
    >
        <span
            class="bg-primary text-primary-foreground grid size-4.5 place-items-center rounded-sm text-xs font-semibold"
            aria-hidden="true"
        >
            J
        </span>
    </button>

    <!-- an open dialog blocks the page, moving and closing the window still work -->
    <div class="pointer-events-auto flex-1" data-tauri-drag-region></div>

    {#if !IS_MAC}
        <div class="pointer-events-auto flex" role="group" aria-label="Window">
            <button
                type="button"
                class={WINDOW_BUTTON_LOOK}
                tabindex="-1"
                onmousedown={keepFocus}
                title="Minimise"
                aria-label="Minimise"
                onclick={minimizeWindow}
            >
                <MinusIcon />
            </button>
            <button
                type="button"
                class={WINDOW_BUTTON_LOOK}
                tabindex="-1"
                onmousedown={keepFocus}
                title={maximizeLabel}
                aria-label={maximizeLabel}
                onclick={toggleMaximizedWindow}
            >
                {#if isMaximized}
                    <CopyIcon class="-scale-x-100" />
                {:else}
                    <SquareIcon />
                {/if}
            </button>
            <button
                type="button"
                class={[WINDOW_BUTTON_LOOK, "hover:bg-window-close hover:text-white"]}
                tabindex="-1"
                onmousedown={keepFocus}
                title="Close"
                aria-label="Close window"
                onclick={closeWindow}
            >
                <XIcon class="size-4!" />
            </button>
        </div>
    {/if}
</header>
