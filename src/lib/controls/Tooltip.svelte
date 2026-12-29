<script lang="ts">
    import { Tooltip } from "bits-ui";
    import { twMerge } from "tailwind-merge";
    import Kbd from "./Kbd.svelte";

    interface Props {
        text: string;
        /** Shortcut after the text, such as "Ctrl+W". Undefined for none. */
        keys?: string;
        /** Element the text is about. The text shows while the tooltip is drawn. */
        anchor: HTMLElement;
        /** Side of the anchor that the text is on. It goes to the opposite one when there is no room. */
        side?: "top" | "bottom" | "left" | "right";
        /** Class of the box with the text, such as its largest width. */
        class?: string;
        /**
         * Runs when the user turns to something else: a press or the focus goes outside, or Escape.
         * The user can select the text then. Without it, presses go through the box.
         */
        onDismiss?: () => void;
    }

    // the pointer covers a text below the anchor, so it is above by default
    let { text, keys, anchor, side = "top", class: className, onDismiss }: Props = $props();

    let box = $state<HTMLElement | null>(null);

    // a press in the text gives the box the focus
    function dismissOutside({ target }: Event): void {
        if (target instanceof Node && !box?.contains(target) && !anchor.contains(target)) {
            onDismiss?.();
        }
    }
</script>

<svelte:window onfocusin={dismissOutside} />

<Tooltip.Provider disableHoverableContent={onDismiss === undefined}>
    <!-- the owner alone opens and closes it -->
    <Tooltip.Root bind:open={() => true, () => {}}>
        <Tooltip.Portal>
            <!-- without onDismiss, Escape and a press are left to the pop-up or dialog below -->
            <Tooltip.Content
                bind:ref={box}
                customAnchor={anchor}
                {side}
                hideWhenDetached
                interactOutsideBehavior={onDismiss === undefined ? "defer-otherwise-ignore" : "close"}
                escapeKeydownBehavior={onDismiss === undefined ? "defer-otherwise-ignore" : "close"}
                onInteractOutside={dismissOutside}
                onEscapeKeydown={() => onDismiss?.()}
                sideOffset={2}
                arrowPadding={6}
                collisionPadding={8}
                class={twMerge(
                    "bg-tooltip text-tooltip-foreground z-60 max-w-75 rounded-md px-2 py-1 text-xs wrap-anywhere whitespace-pre-line shadow-lg",
                    className,
                )}
            >
                {text}
                {#if keys !== undefined}
                    <Kbd {keys} class="ml-1" />
                {/if}
                <Tooltip.Arrow class="text-tooltip">
                    <!-- starts inside the box, so no gap shows between the two -->
                    <svg width="12" height="6" viewBox="0 0 12 6" class="overflow-visible" fill="currentColor">
                        <path d="M0 -1H12V0L7.06 4.94a1.5 1.5 0 0 1-2.12 0L0 0Z" />
                    </svg>
                </Tooltip.Arrow>
            </Tooltip.Content>
        </Tooltip.Portal>
    </Tooltip.Root>
</Tooltip.Provider>
