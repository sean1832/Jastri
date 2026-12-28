<script lang="ts">
    import type { HTMLTextareaAttributes } from "svelte/elements";
    import { twMerge } from "tailwind-merge";

    interface Props extends HTMLTextareaAttributes {
        class?: string;
    }

    let { class: className, ...attributes }: Props = $props();
</script>

<!-- grows with its text, rows is for web views without field-sizing -->
<textarea
    rows={4}
    class={twMerge(
        "bg-box border-input block field-sizing-content max-h-[50vh] min-h-16 w-full resize-y rounded-sm border px-1.75 py-1.25",
        "placeholder:text-muted-foreground aria-invalid:border-destructive",
        className,
    )}
    {...attributes}></textarea>
