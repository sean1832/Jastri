<script lang="ts" module>
    /** Button in a message that puts the content of the box right. */
    export interface Fix {
        readonly label: string;
        readonly onSelect: () => void;
    }
</script>

<script lang="ts">
    import type { Snippet } from "svelte";
    import { twMerge } from "tailwind-merge";

    interface Props {
        /** Id of the message, for `aria-describedby` of the box. */
        id: string;
        /** What is wrong with the content of the box. Null when nothing is. */
        text: string | null;
        /** What to do next, while nothing is wrong. */
        hint?: string;
        /** Shows while the focus is in the box. */
        fix?: Fix;
        /** Class of the area around the box. */
        class?: string;
        /** Class of the message, such as its largest width. As wide as the area by default. */
        messageClass?: string;
        /** Box that the message is about. */
        children: Snippet;
    }

    let { id, text, hint, fix, class: className, messageClass, children }: Props = $props();
</script>

<!-- the message floats, so nothing below it moves. It shows only while the box is used, as it covers the next row -->
<div class={twMerge("group/validation relative", className)}>
    {@render children()}
    {#if text !== null || hint !== undefined}
        <p
            {id}
            role="status"
            class={twMerge(
                "bg-popover text-popover-foreground pointer-events-none absolute top-full left-0 z-10 mt-0.5 w-max max-w-full rounded-sm border px-2 py-1 wrap-anywhere whitespace-normal shadow-lg",
                "hidden group-focus-within/validation:block group-hover/validation:block",
                text === null ? "border-border" : "border-destructive",
                messageClass,
            )}
        >
            {text ?? hint}
            {#if fix}
                <!-- a press leaves the cursor in the box, or the message would close first -->
                <button
                    type="button"
                    class="text-link pointer-events-auto ml-1 hidden cursor-pointer whitespace-nowrap group-focus-within/validation:inline hover:underline"
                    onmousedown={(event) => event.preventDefault()}
                    onclick={fix.onSelect}
                >
                    {fix.label}
                </button>
            {/if}
        </p>
    {/if}
</div>
