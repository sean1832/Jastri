<script lang="ts">
    import { Popover } from "bits-ui";
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";
    import type { MenuPoint } from "./menu-point";

    interface Props {
        id?: string;
        /** Name of the panel, for screen readers. */
        label: string;
        /** Element or place that the panel hangs from. The panel is open while it is drawn. */
        anchor: HTMLElement | MenuPoint;
        /** Side of the anchor that the panel lines up with. */
        align?: "start" | "end";
        class?: string;
        /** Runs on opening. The first control takes the focus unless the event is prevented. */
        onOpenFocus?: (event: Event) => void;
        /** Runs when the focus goes to an element outside the panel. The panel closes by default. */
        onFocusOutside?: (event: FocusEvent) => void;
        /** Runs on Escape, before `onClose`. */
        onEscape?: () => void;
        onClose: () => void;
        children: Snippet;
    }

    let {
        id,
        label,
        anchor,
        align = "start",
        class: className,
        onOpenFocus,
        onEscape,
        onClose,
        onFocusOutside = () => onClose(),
        children,
    }: Props = $props();
</script>

<Popover.Root open onOpenChange={(isStillOpen) => !isStillOpen && onClose()}>
    <Popover.Portal>
        <!-- no focus trap, so a press on another box closes the panel and lands in the box -->
        <Popover.Content
            {id}
            customAnchor={anchor}
            {align}
            sideOffset={4}
            collisionPadding={8}
            trapFocus={false}
            aria-label={label}
            onOpenAutoFocus={onOpenFocus}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeydown={onEscape}
            {onFocusOutside}
            class={twMerge(
                "bg-popover text-popover-foreground z-30 rounded-lg border p-1.5 shadow-lg outline-none",
                className,
            )}
        >
            {@render children()}
        </Popover.Content>
    </Popover.Portal>
</Popover.Root>
