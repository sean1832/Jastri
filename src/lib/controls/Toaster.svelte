<script lang="ts">
    import { Toaster } from "svelte-sonner";

    const SHOW_MILLISECONDS = 8000; // time to read a sentence and reach the button
    const OFFSET = { bottom: 20, right: 36 }; // px from the window, the scroll bar of the page takes about 16 on the right
</script>

<!-- unstyled, as its own styles would win over Tailwind classes -->
<Toaster
    position="bottom-right"
    offset={OFFSET}
    duration={SHOW_MILLISECONDS}
    pauseWhenPageIsHidden
    toastOptions={{
        unstyled: true,
        class: "bg-popover text-popover-foreground flex w-(--width) items-center gap-3 rounded-lg border p-3 text-sm shadow-lg",
        classes: {
            content: "min-w-0 flex-1 wrap-anywhere",
            actionButton:
                "border-primary bg-primary text-primary-foreground h-6.5 shrink-0 cursor-pointer rounded-sm border px-2.5 text-xs whitespace-nowrap hover:bg-[linear-gradient(var(--color-accent),var(--color-accent))] focus-visible:outline-offset-2",
        },
    }}
    style="font-family: inherit"
/>
