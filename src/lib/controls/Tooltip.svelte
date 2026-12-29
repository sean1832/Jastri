<script lang="ts">
    import { Tooltip } from "bits-ui";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";

    interface Props {
        text: string;
        /** Side of the trigger that the text is on. It goes to the opposite one when there is no room. */
        side?: "top" | "bottom" | "left" | "right";
        /** Whether a click shows the text, for a button that does nothing else. A click hides it by default. */
        opensOnClick?: boolean;
        /** Class of the box with the text, such as its largest width. */
        class?: string;
        /** Element that the text is about. It must take the attributes, and focus for keyboard users. */
        trigger: Snippet<[attributes: Record<string, unknown>]>;
    }

    // the pointer covers a text below the trigger, so it is above by default
    let { text, side = "top", opensOnClick = false, class: className, trigger }: Props = $props();

    let isOpen = $state(false);

    function openOnClick(): void {
        if (opensOnClick) {
            isOpen = true;
        }
    }
</script>

<Tooltip.Provider delayDuration={200} disableCloseOnTriggerClick={opensOnClick}>
    <Tooltip.Root bind:open={isOpen}>
        <Tooltip.Trigger onclick={openOnClick}>
            {#snippet child({ props: attributes })}
                {@render trigger(attributes)}
            {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal>
            <Tooltip.Content
                {side}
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
