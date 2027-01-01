<script lang="ts">
    import type { Snippet } from "svelte";
    import type { HTMLInputAttributes } from "svelte/elements";
    import { twMerge } from "tailwind-merge";

    interface Props extends HTMLInputAttributes {
        /** Class of the whole box, with the controls inside it. */
        class?: string;
        /** Small icon or button inside the box, before the text. */
        start?: Snippet;
        /** Controls inside the box, after the text, such as a small button or a drop-down list. */
        controls?: Snippet;
    }

    let { class: className, start, controls, ...attributes }: Props = $props();
</script>

{#if start || controls}
    <!-- the box looks like a plain input. Its outline shows only while the text has the focus, a control has its own -->
    <!-- in a narrow box, the controls that do not fit wrap to a second line, which is cut off -->
    <div
        class={twMerge(
            "bg-box border-input flex h-7 w-full flex-wrap items-center overflow-clip rounded-sm border pr-0.5",
            "has-[>input[aria-invalid=true]]:border-destructive",
            "has-[>input:focus-visible]:outline-ring has-[>input:focus-visible]:outline has-[>input:focus-visible]:-outline-offset-1",
            className,
        )}
    >
        {@render start?.()}
        <!-- without a width of its own, the default one would stretch the box -->
        <input
            class="placeholder:text-muted-foreground h-full w-0 min-w-12 flex-1 bg-transparent px-1.75 outline-none"
            {...attributes}
        />
        {@render controls?.()}
    </div>
{:else}
    <input
        class={twMerge(
            "bg-box border-input h-7 w-full rounded-sm border px-1.75",
            "placeholder:text-muted-foreground aria-invalid:border-destructive",
            className,
        )}
        {...attributes}
    />
{/if}
