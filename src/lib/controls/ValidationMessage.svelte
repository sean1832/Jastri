<script lang="ts">
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";

    interface Props {
        /** Id of the message, for `aria-describedby` of the box. */
        id: string;
        /** What is wrong with the content of the box. Null when nothing is. */
        text: string | null;
        /** Class of the area around the box. */
        class?: string;
        /** Class of the message, such as its largest width. As wide as the area by default. */
        messageClass?: string;
        /** Box that the message is about. */
        children: Snippet;
    }

    let { id, text, class: className, messageClass, children }: Props = $props();
</script>

<!-- the message floats, so nothing below it moves. It shows only while the box is used, as it covers the next row -->
<div class={twMerge("group/validation relative", className)}>
    {@render children()}
    {#if text !== null}
        <p
            {id}
            role="status"
            class={twMerge(
                "border-destructive bg-popover text-popover-foreground pointer-events-none absolute top-full left-0 z-10 mt-0.5 w-max max-w-full rounded-sm border px-2 py-1 wrap-anywhere whitespace-normal shadow-lg",
                "hidden group-focus-within/validation:block group-hover/validation:block",
                messageClass,
            )}
        >
            {text}
        </p>
    {/if}
</div>
