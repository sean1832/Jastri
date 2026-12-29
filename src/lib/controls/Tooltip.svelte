<script lang="ts">
    import { Tooltip } from "bits-ui";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";

    interface Props {
        text: string;
        /** Side of the trigger that the text is on. It goes to the opposite one when there is no room. */
        side?: "top" | "bottom" | "left" | "right";
        /** Whether the text shows. The owner can bind it to keep the text open. */
        isOpen?: boolean;
        /** Whether a click on the trigger hides the text. */
        closesOnClick?: boolean;
        /** Runs when the user turns to something else: a press or the focus goes outside, or Escape. */
        onDismiss?: () => void;
        /** Class of the box with the text, such as its largest width. */
        class?: string;
        /** Element that the text is about. It must take the attributes, and focus for keyboard users. */
        trigger: Snippet<[attributes: Record<string, unknown>]>;
    }

    // the pointer covers a text below the trigger, so it is above by default
    let {
        text,
        side = "top",
        isOpen = $bindable(false),
        closesOnClick = true,
        onDismiss,
        class: className,
        trigger,
    }: Props = $props();

    let box = $state<HTMLElement | null>(null);

    // a press in the text gives the box the focus, the user may want to select it
    function dismissOnLeave({ relatedTarget }: FocusEvent): void {
        if (relatedTarget instanceof Node && !box?.contains(relatedTarget)) {
            onDismiss?.();
        }
    }
</script>

<Tooltip.Provider delayDuration={200} disableCloseOnTriggerClick={!closesOnClick}>
    <Tooltip.Root bind:open={isOpen}>
        <Tooltip.Trigger onfocusout={dismissOnLeave}>
            {#snippet child({ props: attributes })}
                {@render trigger(attributes)}
            {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal>
            <Tooltip.Content
                bind:ref={box}
                {side}
                hideWhenDetached
                onInteractOutside={() => onDismiss?.()}
                onEscapeKeydown={() => onDismiss?.()}
                onfocusout={dismissOnLeave}
                sideOffset={2}
                arrowPadding={6}
                collisionPadding={8}
                class={twMerge(
                    "bg-tooltip text-tooltip-foreground z-30 max-w-75 rounded-md px-2 py-1 text-xs wrap-anywhere whitespace-pre-line shadow-lg",
                    className,
                )}
            >
                {text}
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
